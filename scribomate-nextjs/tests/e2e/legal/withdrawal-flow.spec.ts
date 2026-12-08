/**
 * Way 1 of 4: a statutory withdrawal, end to end.
 *
 * A customer buys, writes to info@ within fourteen days, and gets the full
 * price of that one order back. The declaration arrives as an email, so an
 * operator files it; the payout happens in the Lemon Squeezy dashboard and is
 * then acknowledged here, which is the step that moves the credits.
 *
 * What this test is for is not the clicking — that is covered by component
 * tests — but the **artefacts**. If this ever has to be defended, what gets
 * produced is the stored consent wording, the date of receipt, the amount, and
 * the record that the money went back. So each of those is asserted against the
 * database rather than against the screen.
 *
 * Runs against local Supabase with a seeded purchase. The real purchase path
 * (Lemon Squeezy webhook) is a separate, manual verification: it needs a card.
 */

import { test, expect } from '@playwright/test';
import { TEST_USERS } from '../fixtures/local-auth.fixture';
import { APP_BASE_URL, LOCAL_SUPABASE_URL, LOCAL_ANON_KEY, LOCAL_PROJECT_REF, APP_HOST } from '../fixtures/local-supabase';
import { createClient } from '@supabase/supabase-js';
import {
  seedLegalFlowUser,
  cleanupLegalFlowUser,
  acceptTermsForAdmin,
  readRefundRequest,
  readCreditsRemaining,
  currentConsentText,
  LEGAL_TEST_USER,
  LEGAL_TEST_PURCHASE,
} from '../helpers/legal-flow-setup';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';
import { queryLocalDB, execLocalSQL } from '../helpers/db-helper';

/** Signs in as the seeded admin and returns a browser context carrying it. */
async function adminContext(browser: import('@playwright/test').Browser) {
  const supabase = createClient(LOCAL_SUPABASE_URL, LOCAL_ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: TEST_USERS.admin.email,
    password: TEST_USERS.admin.password,
  });
  if (error || !data.session) {
    throw new Error(`Admin login failed: ${error?.message ?? 'no session'}`);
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

// Serial on purpose: every case seeds and tears down the same fixed account,
// so running them in parallel makes them fight over the same rows.
test.describe.configure({ mode: 'serial' });

test.describe('Way 1 — statutory withdrawal', () => {
  test.beforeEach(() => {
    seedLegalFlowUser({ acceptedTosVersion: CURRENT_TOS_VERSION });
    // The consent gate blocks admin screens too, with a modal that cannot be
    // dismissed. Correct behaviour, and it would hide every page this test
    // needs — so the operator accepts, as they would in production.
    acceptTermsForAdmin(TEST_USERS.admin.id, TEST_USERS.admin.email);
  });

  test.afterEach(() => {
    cleanupLegalFlowUser();
  });

  test('the purchase carries the exact wording the customer accepted', () => {
    // Before anything else: the evidence a withdrawal case rests on. If this
    // does not match the shipped constant, every later assertion is about a
    // purchase no real customer could have made.
    const rows = queryLocalDB<{
      withdrawal_consent_text: string;
      withdrawal_consent_given: string;
      paid_total_cents: string;
      paid_tax_cents: string;
    }>(
      `SELECT withdrawal_consent_text, withdrawal_consent_given::text, paid_total_cents::text, paid_tax_cents::text FROM bill_credit_purchases WHERE id = '${LEGAL_TEST_PURCHASE.id}'`
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].withdrawal_consent_text).toBe(currentConsentText());
    expect(rows[0].withdrawal_consent_given).toBe('true');
    expect(Number(rows[0].paid_total_cents)).toBe(LEGAL_TEST_PURCHASE.paidTotalCents);
    expect(Number(rows[0].paid_tax_cents)).toBe(LEGAL_TEST_PURCHASE.paidTaxCents);
  });

  test('operator files the withdrawal, settles it, and the credits move', async ({ browser }) => {
    const context = await adminContext(browser);
    const page = await context.newPage();

    try {
      // --- File it, dated when the declaration actually arrived -------------
      // Three days ago: the fourteen days run from receipt, so a request filed
      // today must still show eleven days left, not fourteen.
      const receivedAt = new Date(Date.now() - 3 * 86_400_000).toISOString();

      const filed = await page.request.post(`${APP_BASE_URL}/api/admin/refund-requests`, {
        data: {
          userId: LEGAL_TEST_USER.id,
          reason: 'withdrawal',
          purchaseId: LEGAL_TEST_PURCHASE.id,
          receivedAt,
          notes: 'E2E: Widerruf per E-Mail eingegangen',
        },
      });
      expect(filed.status(), `filing failed: ${await filed.text()}`).toBe(201);

      const request = readRefundRequest();
      expect(request).not.toBeNull();
      expect(request!.reason).toBe('withdrawal');
      expect(request!.status).toBe('pending');

      // A withdrawal returns the full price of that order — not the leftover
      // balance, which is the other calculation entirely.
      expect(Number(request!.refundable_cents)).toBe(LEGAL_TEST_PURCHASE.paidTotalCents);

      // The clock started on receipt, not on filing.
      const daysSinceReceipt = Math.round(
        (Date.now() - new Date(request!.received_at).getTime()) / 86_400_000
      );
      expect(daysSinceReceipt).toBe(3);

      // --- It shows up in the queue ----------------------------------------
      await page.goto(`${APP_BASE_URL}/admin/refunds`);

      // Generous first wait: the dev server compiles this route on first visit,
      // and the amount is what tells a filled queue from an empty one — the
      // word "Widerruf" also appears in the page's own description.
      await expect(page.getByText(/9,99/).first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText('e2e-legal@scribomate.test')).toBeVisible();
      // Eleven days left of the statutory fourteen — the clock ran from receipt.
      await expect(page.getByText(/noch 11 Tage/)).toBeVisible();
      // And the work order names the Lemon Squeezy number to refund.
      await expect(page.getByText(/#990001/)).toBeVisible();

      // --- Settle it, the way an operator does after paying out -------------
      const creditsBefore = readCreditsRemaining();
      expect(creditsBefore).toBe(LEGAL_TEST_PURCHASE.credits);

      const settled = await page.request.patch(
        `${APP_BASE_URL}/api/admin/refund-requests/${request!.id}`,
        { data: { complete: true, refundReference: 'e2e-ls-refund-0001' } }
      );
      expect(settled.status()).toBe(200);

      // --- The artefacts ----------------------------------------------------
      const after = readRefundRequest();
      expect(after!.status).toBe('completed');

      // The credits are gone: a refunded purchase must not leave spendable
      // balance behind, or the customer is paid twice.
      expect(readCreditsRemaining()).toBe(0);

      // The payout is traceable to the Lemon Squeezy record.
      const reference = execLocalSQL(
        `SELECT refund_reference FROM bill_refund_requests WHERE id = '${after!.id}'`
      );
      expect(reference).toBe('e2e-ls-refund-0001');

      // And the deduction is in the ledger, not just in the balance.
      const ledger = queryLocalDB<{ amount_change: string; reason: string }>(
        `SELECT amount_change::text, reason FROM bill_credit_ledger WHERE user_id = '${LEGAL_TEST_USER.id}' ORDER BY created_at DESC LIMIT 1`
      );
      expect(ledger).toHaveLength(1);
      expect(Number(ledger[0].amount_change)).toBeLessThan(0);
    } finally {
      await context.close();
    }
  });

  test('a second withdrawal for the same order is refused, not filed twice', async ({ browser }) => {
    const context = await adminContext(browser);
    const page = await context.newPage();

    try {
      const body = {
        userId: LEGAL_TEST_USER.id,
        reason: 'withdrawal',
        purchaseId: LEGAL_TEST_PURCHASE.id,
        receivedAt: new Date().toISOString(),
      };

      const first = await page.request.post(`${APP_BASE_URL}/api/admin/refund-requests`, {
        data: body,
      });
      expect(first.status()).toBe(201);

      // Same case entered twice — by a second operator, or by the same one
      // after a reload. It must not become two payouts.
      const second = await page.request.post(`${APP_BASE_URL}/api/admin/refund-requests`, {
        data: body,
      });
      expect(second.status()).toBe(200);
      expect((await second.json()).created).toBe(false);

      const count = execLocalSQL(
        `SELECT count(*)::text FROM bill_refund_requests WHERE email_at_request = '${LEGAL_TEST_USER.email}'`
      );
      expect(Number(count)).toBe(1);
    } finally {
      await context.close();
    }
  });
});
