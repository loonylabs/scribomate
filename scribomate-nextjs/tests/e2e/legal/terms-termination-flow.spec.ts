/**
 * Way 2 of 4: the customer does not accept the changed terms.
 *
 * A refusal leads to termination with notice, not a lock-out (the chosen
 * route): the contract ends on a date, and until then the customer works on
 * and spends the credit they paid for. What is left at the deadline is
 * refunded. The notice email is what starts the clock — it runs from receipt,
 * not from the next login, or someone who never logs in would never be told.
 *
 * The real send is behind an env flag. An automated suite that mails a human on
 * every run trains that human to ignore it, and the notice is precisely the
 * message that must not be ignored. Everything else here runs unattended.
 *
 * Set LEGAL_SEND_REAL_MAIL=1 to include the delivery case.
 */

import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { TEST_USERS } from '../fixtures/local-auth.fixture';
import {
  APP_BASE_URL,
  APP_HOST,
  LOCAL_ANON_KEY,
  LOCAL_PROJECT_REF,
  LOCAL_SUPABASE_URL,
} from '../fixtures/local-supabase';
import {
  seedLegalFlowUser,
  cleanupLegalFlowUser,
  acceptTermsForAdmin,
  isolateTestAccountForNotice,
  releaseNoticeIsolation,
  readRefundRequest,
  LEGAL_TEST_USER,
  LEGAL_TEST_PURCHASE,
} from '../helpers/legal-flow-setup';
import { execLocalSQL, execLocalSQLPiped, queryLocalDB } from '../helpers/db-helper';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';

const SENDS_REAL_MAIL = process.env.LEGAL_SEND_REAL_MAIL === '1';

/**
 * A browser context carrying that account's session cookie.
 *
 * It has to be the cookie: the app authenticates through @supabase/ssr, which
 * reads cookies and ignores an Authorization header. Passing a bearer token
 * instead silently acts as whoever the context was already logged in as — in
 * this suite, the admin — and the assertions then describe the wrong account.
 */
async function contextFor(
  browser: import('@playwright/test').Browser,
  account: { email: string; password: string }
) {
  const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  if (error || !data.session) {
    throw new Error(`Login failed for ${account.email}: ${error?.message}`);
  }

  const session = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
    expires_in: data.session.expires_in,
    token_type: data.session.token_type,
    user: data.session.user,
  };

  const context = await browser.newContext();
  await context.addCookies([
    {
      name: `sb-${LOCAL_PROJECT_REF}-auth-token`,
      value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'),
      domain: APP_HOST,
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);
  return context;
}

const adminContext = (browser: import('@playwright/test').Browser) =>
  contextFor(browser, TEST_USERS.admin);

/** Termination state currently recorded on the test account. */
function readTerminationState() {
  const rows = queryLocalDB<{
    tos_termination_notified_at: string | null;
    tos_termination_effective_at: string | null;
  }>(
    `SELECT tos_termination_notified_at::text, tos_termination_effective_at::text FROM user_profiles WHERE id = '${LEGAL_TEST_USER.id}'`
  );
  return rows[0] ?? null;
}

test.describe.configure({ mode: 'serial' });

test.describe('Way 2 — terms not accepted', () => {
  test.beforeEach(() => {
    // No acceptance: this account is the one the notice is about.
    seedLegalFlowUser({ acceptedTosVersion: null });
    acceptTermsForAdmin(TEST_USERS.admin.id, TEST_USERS.admin.email);
  });

  test.afterEach(() => {
    releaseNoticeIsolation();
    cleanupLegalFlowUser();
  });

  test('the dry run reports who would be told, and changes nothing', async ({ browser }) => {
    const context = await adminContext(browser);
    const page = await context.newPage();

    try {
      const before = readTerminationState();
      expect(before?.tos_termination_notified_at).toBeNull();

      const response = await page.request.post(`${APP_BASE_URL}/api/admin/terms-notice`, {
        data: { dryRun: true },
      });
      expect(response.status()).toBe(200);

      const result = await response.json();
      expect(result.candidates).toBeGreaterThanOrEqual(1);
      expect(result.sent).toBe(0);

      // Ninety days out, to the day.
      const days = Math.round(
        (new Date(result.effectiveAt).getTime() - Date.now()) / 86_400_000
      );
      expect(days).toBe(90);

      // Nothing was written — a dry run that leaves a deadline behind would be
      // worse than no dry run at all.
      expect(readTerminationState()?.tos_termination_notified_at).toBeNull();
    } finally {
      await context.close();
    }
  });

  test('accepting the terms withdraws a running termination', async ({ browser }) => {
    // As the customer, not the admin: the acceptance is theirs.
    const context = await contextFor(browser, LEGAL_TEST_USER);
    const page = await context.newPage();

    try {
      // A notice has gone out and the contract has an end date.
      execLocalSQLPiped(`
        UPDATE public.user_profiles
        SET tos_termination_notified_at = NOW() - INTERVAL '10 days',
            tos_termination_effective_at = NOW() + INTERVAL '80 days'
        WHERE id = '${LEGAL_TEST_USER.id}';
      `);
      expect(readTerminationState()?.tos_termination_effective_at).not.toBeNull();

      const accepted = await page.request.post(`${APP_BASE_URL}/api/compliance/tos/accept`, {
        data: {},
      });
      expect(accepted.ok(), `accept failed: ${await accepted.text()}`).toBe(true);

      // The acceptance is on record for this account, not someone else's.
      const onRecord = execLocalSQL(
        `SELECT count(*)::text FROM aud_tos_acceptances WHERE user_id = '${LEGAL_TEST_USER.id}' AND tos_version = '${CURRENT_TOS_VERSION}'`
      );
      expect(Number(onRecord)).toBe(1);

      // Consent ends the termination: the contract continues, and the account
      // must not turn up in a later run for a decision it has since reversed.
      const after = readTerminationState();
      expect(after?.tos_termination_effective_at).toBeNull();
      expect(after?.tos_termination_notified_at).toBeNull();
    } finally {
      await context.close();
    }
  });

  test('the deadline run ends the contract and files the refund', async ({ browser }) => {
    const context = await adminContext(browser);
    const page = await context.newPage();

    try {
      // Notice served 91 days ago; the period ran out yesterday.
      execLocalSQLPiped(`
        UPDATE public.user_profiles
        SET tos_termination_notified_at = NOW() - INTERVAL '91 days',
            tos_termination_effective_at = NOW() - INTERVAL '1 day'
        WHERE id = '${LEGAL_TEST_USER.id}';
      `);

      const preview = await page.request.post(
        `${APP_BASE_URL}/api/admin/terms-notice/terminate`,
        { data: { dryRun: true } }
      );
      const previewBody = await preview.json();
      expect(previewBody.due).toBeGreaterThanOrEqual(1);
      expect(previewBody.users.map((u: { email: string }) => u.email)).toContain(
        LEGAL_TEST_USER.email
      );
      // A dry run must not file anything.
      expect(readRefundRequest()).toBeNull();

      const run = await page.request.post(`${APP_BASE_URL}/api/admin/terms-notice/terminate`, {
        data: {},
      });
      expect(run.status()).toBe(200);
      expect((await run.json()).refundsFiled).toBeGreaterThanOrEqual(1);

      // --- The artefacts ---------------------------------------------------
      const request = readRefundRequest();
      expect(request).not.toBeNull();
      expect(request!.reason).toBe('tos_terminated');
      expect(request!.status).toBe('pending');

      // Leftover balance, not the order price: this is the other calculation.
      // The account holds all 500 000 credits it bought for 9,99 €.
      expect(Number(request!.refundable_cents)).toBe(LEGAL_TEST_PURCHASE.paidTotalCents);
      expect(Number(request!.credits_at_request)).toBe(LEGAL_TEST_PURCHASE.credits);

      // The account is still standing. Termination ends a contract; deleting
      // the data is a separate decision, and the money comes first.
      const stillThere = execLocalSQL(
        `SELECT count(*)::text FROM user_profiles WHERE id = '${LEGAL_TEST_USER.id}'`
      );
      expect(Number(stillThere)).toBe(1);

      // Running it twice must not file twice.
      await page.request.post(`${APP_BASE_URL}/api/admin/terms-notice/terminate`, { data: {} });
      const count = execLocalSQL(
        `SELECT count(*)::text FROM bill_refund_requests WHERE email_at_request = '${LEGAL_TEST_USER.email}'`
      );
      expect(Number(count)).toBe(1);
    } finally {
      await context.close();
    }
  });

  test('the notice reaches a real inbox and starts the clock', async ({ browser }) => {
    test.skip(
      !SENDS_REAL_MAIL,
      'Sends a real email. Run with LEGAL_SEND_REAL_MAIL=1 when a human is watching the inbox.'
    );

    const context = await adminContext(browser);
    const page = await context.newPage();

    try {
      // Refuses to proceed if anyone but the test account would be written to.
      isolateTestAccountForNotice();

      const response = await page.request.post(`${APP_BASE_URL}/api/admin/terms-notice`, {
        data: {},
      });
      expect(response.status()).toBe(200);

      const result = await response.json();
      expect(result.sent, `delivery failed: ${JSON.stringify(result.failures)}`).toBe(1);
      expect(result.failed).toBe(0);

      // The clock started, and it started on delivery.
      const state = readTerminationState();
      expect(state?.tos_termination_notified_at).not.toBeNull();
      expect(state?.tos_termination_effective_at).not.toBeNull();

      const days = Math.round(
        (new Date(state!.tos_termination_effective_at!).getTime() - Date.now()) / 86_400_000
      );
      expect(days).toBe(90);

      console.log(
        `[Way 2] Notice sent to ${LEGAL_TEST_USER.email}; contract would end ${state!.tos_termination_effective_at}`
      );
    } finally {
      await context.close();
    }
  });
});
