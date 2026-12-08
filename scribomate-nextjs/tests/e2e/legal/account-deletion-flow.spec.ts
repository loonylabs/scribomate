/**
 * Way 3 of 4: the customer deletes their account with paid credit left.
 *
 * Letting paid credit lapse without a word would be legally attackable, so
 * deletion offers the money back first. That produces two
 * outcomes, and both leave a record:
 *
 *   - **Take the refund.** Deletion is blocked until the payout is done — the
 *     money goes back through Lemon Squeezy against the original order, and
 *     once the account is gone there is nobody left to reconcile it with. The
 *     block states a turnaround so it cannot become an open-ended obstacle to
 *     Art. 17.
 *   - **Waive it.** The account goes, but a record of what was forgone stays,
 *     filed as rejected. Without it the only trace of a waiver would be its
 *     absence, which proves nothing either way.
 *
 * The assertions are about what survives. A deletion test that only checks
 * that rows are gone would pass just as happily if the evidence went with them.
 */

import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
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
  readRefundRequest,
  LEGAL_TEST_USER,
  LEGAL_TEST_PURCHASE,
  LEDGER_SEED_REASON,
} from '../helpers/legal-flow-setup';
import { execLocalSQL, execLocalSQLPiped, queryLocalDB } from '../helpers/db-helper';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';

async function customerContext(browser: import('@playwright/test').Browser) {
  const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: LEGAL_TEST_USER.email,
    password: LEGAL_TEST_USER.password,
  });
  if (error || !data.session) throw new Error(`Login failed: ${error?.message}`);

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

const accountExists = () =>
  Number(
    execLocalSQL(
      `SELECT count(*)::text FROM user_profiles WHERE id = '${LEGAL_TEST_USER.id}'`
    )
  ) === 1;

test.describe.configure({ mode: 'serial' });

test.describe('Way 3 — account deletion with paid credit', () => {
  test.beforeEach(() => {
    seedLegalFlowUser({ acceptedTosVersion: CURRENT_TOS_VERSION });
  });

  test.afterEach(() => {
    cleanupLegalFlowUser();
  });

  test('the customer is offered the money back before anything is deleted', async ({
    browser,
  }) => {
    const context = await customerContext(browser);
    const page = await context.newPage();

    try {
      // What the account screen asks for before it will delete anything.
      const response = await page.request.get(`${APP_BASE_URL}/api/account/refund-request`);
      expect(response.status()).toBe(200);

      const offer = await response.json();
      expect(offer.refundableCents).toBe(LEGAL_TEST_PURCHASE.paidTotalCents);
      expect(offer.currency).toBe('EUR');

      // Merely asking must not file anything — the offer is a question, not a
      // decision.
      expect(readRefundRequest()).toBeNull();
      expect(accountExists()).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('taking the refund blocks deletion until the payout is done', async ({ browser }) => {
    const context = await customerContext(browser);
    const page = await context.newPage();

    try {
      const filed = await page.request.post(`${APP_BASE_URL}/api/account/refund-request`, {
        data: { reason: 'account_deletion' },
      });
      expect(filed.ok(), `filing failed: ${await filed.text()}`).toBe(true);

      const request = readRefundRequest();
      expect(request).not.toBeNull();
      expect(request!.reason).toBe('account_deletion');
      expect(request!.status).toBe('pending');
      expect(Number(request!.refundable_cents)).toBe(LEGAL_TEST_PURCHASE.paidTotalCents);

      // Deleting now would strand the payout: the refund goes back against the
      // original order, and there would be nobody left to reconcile it with.
      const deletion = await page.request.put(`${APP_BASE_URL}/api/users/account/delete`);
      expect(deletion.status()).toBe(400);

      const body = await deletion.text();
      // The refusal has to name a turnaround. A block without one would turn
      // "we owe you money" into an open-ended obstacle to Art. 17.
      expect(body).toMatch(/14 Tagen/);

      expect(accountExists()).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('waiving it deletes the account but keeps proof of what was forgone', async ({
    browser,
  }) => {
    const context = await customerContext(browser);
    const page = await context.newPage();

    try {
      const deletion = await page.request.put(`${APP_BASE_URL}/api/users/account/delete`);
      expect(deletion.status(), `deletion failed: ${await deletion.text()}`).toBe(200);

      // Give the cascade a moment; it runs several statements.
      await page.waitForTimeout(2000);

      // --- Gone -------------------------------------------------------------
      expect(accountExists()).toBe(false);
      expect(
        Number(execLocalSQL(`SELECT count(*)::text FROM auth.users WHERE id = '${LEGAL_TEST_USER.id}'`))
      ).toBe(0);

      // --- Kept -------------------------------------------------------------
      // The waiver: what was offered, what was forgone, and that nothing will
      // be paid. Filed against the address, because the user id is gone.
      const waiver = readRefundRequest();
      expect(waiver).not.toBeNull();
      expect(waiver!.reason).toBe('account_deletion');
      expect(waiver!.status).toBe('rejected');
      expect(Number(waiver!.refundable_cents)).toBe(LEGAL_TEST_PURCHASE.paidTotalCents);
      expect(Number(waiver!.credits_at_request)).toBe(LEGAL_TEST_PURCHASE.credits);
      // Survives without a person attached — that is what makes it a snapshot.
      expect(waiver!.user_id).toBeNull();

      // The purchase record keeps the address and the consent wording: a
      // receipt cannot be evidenced without them.
      const purchase = queryLocalDB<{
        email_at_purchase: string;
        user_id: string | null;
        withdrawal_consent_text: string;
      }>(
        `SELECT email_at_purchase, user_id, withdrawal_consent_text FROM bill_credit_purchases WHERE id = '${LEGAL_TEST_PURCHASE.id}'`
      );
      expect(purchase).toHaveLength(1);
      expect(purchase[0].user_id).toBeNull();
      expect(purchase[0].email_at_purchase).toBe(LEGAL_TEST_USER.email);
      expect(purchase[0].withdrawal_consent_text.length).toBeGreaterThan(50);

      // The terms acceptance stays too — § 147 AO, and it is the only proof
      // that this customer ever agreed to anything.
      const acceptance = queryLocalDB<{ user_id: string | null; tos_version: string }>(
        `SELECT user_id, tos_version FROM aud_tos_acceptances WHERE email_at_acceptance = '${LEGAL_TEST_USER.email}'`
      );
      expect(acceptance.length).toBeGreaterThanOrEqual(1);
      expect(acceptance[0].user_id).toBeNull();

      // And the credit booking, which used to be deleted outright until
      // 2026-08-01. Eight years under § 147 AO, without a person attached.
      const ledger = queryLocalDB<{ user_id: string | null; amount_change: string }>(
        `SELECT user_id, amount_change::text FROM bill_credit_ledger WHERE reason = '${LEDGER_SEED_REASON}'`
      );
      // Asserting the row is there first: an empty result would let a loop
      // over it "pass" while proving nothing at all.
      expect(ledger).toHaveLength(1);
      expect(ledger[0].user_id).toBeNull();
      expect(Number(ledger[0].amount_change)).toBe(LEGAL_TEST_PURCHASE.credits);
    } finally {
      await context.close();
    }
  });

  test('an account with nothing paid is deleted without filing a waiver', async ({
    browser,
  }) => {
    // Nothing was bought, so there is nothing to forgo — filing an empty
    // waiver would put a €0 row in the operator's queue for no reason.
    execLocalSQLPiped(
      `DELETE FROM public.bill_credit_purchases WHERE id = '${LEGAL_TEST_PURCHASE.id}';`
    );

    const context = await customerContext(browser);
    const page = await context.newPage();

    try {
      const deletion = await page.request.put(`${APP_BASE_URL}/api/users/account/delete`);
      expect(deletion.status()).toBe(200);
      await page.waitForTimeout(2000);

      expect(accountExists()).toBe(false);
      expect(readRefundRequest()).toBeNull();
    } finally {
      await context.close();
    }
  });
});
