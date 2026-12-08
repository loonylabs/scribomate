// tests/e2e/helpers/legal-flow-setup.ts
//
// Test data for the four ways money goes back to a customer.
//
// The fixture builds a purchase that looks like a real one rather than a
// minimal stub: the amount actually charged, the tax, the Lemon Squeezy order
// number, and — the part that matters most — the exact consent wording the
// customer accepted. That text is evidence, and a test that invents it proves
// nothing about what a buyer saw.
//
// Real delivery is opt-in (LEGAL_SEND_REAL_MAIL=1, see docs/TESTING.md). Before
// enabling it, point LEGAL_TEST_USER.email at an inbox you can read: a run then
// puts the order confirmation and the terms notice in front of a human, who is
// the only one who can say whether what arrived is what should have arrived.

import { execLocalSQL, execLocalSQLPiped, queryLocalDB } from './db-helper';
import { WITHDRAWAL_CONSENT_TEXTS } from '@/shared/config/withdrawal-consent';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';

/** Fixed ids so a failed run can be cleaned up without guessing. */
export const LEGAL_TEST_USER = {
  id: 'e2e00000-0000-4000-a000-0000000000f1',
  email: 'e2e-legal@scribomate.test',
  password: 'Legal-Flow-2026!',
} as const;

export const LEGAL_TEST_PURCHASE = {
  // Note the `b` in the fourth group: that nibble is the UUID variant, and only
  // 8/9/a/b are valid. Postgres accepts anything hex-shaped, Zod's .uuid() does
  // not — so a `d` here fails at the API with a bare "Invalid UUID" while the
  // seed looks perfectly fine.
  id: 'e2e00000-0000-4000-b0f1-0000000000f1',
  lsOrderNumber: 990001,
  /** 9,99 € gross, of which 1,59 € VAT — a plausible German consumer order. */
  paidTotalCents: 999,
  paidTaxCents: 159,
  credits: 500_000,
} as const;

/** Marks the seeded ledger booking so assertions can find it after deletion. */
export const LEDGER_SEED_REASON = 'e2e-legal-flow-seed';

/** SQL-escape a literal. */
const q = (value: string) => value.replace(/'/g, "''");

export interface SeedOptions {
  /** Credits left on the account at the start of the flow. */
  creditsRemaining?: number;
  /** Terms version the account has accepted, or null for "never accepted". */
  acceptedTosVersion?: string | null;
  /**
   * Mark the purchase as a Lemon Squeezy test-mode order. Defaults to false,
   * because a test-mode order is deliberately **not** refundable (no real money
   * changed hands, see `carriedMoney` in refund.service.ts) — seeding one and
   * expecting a refund produces a confusing `nothing_refundable`.
   */
  isTestMode?: boolean;
}

/**
 * Creates the account, its balance and one completed purchase.
 *
 * Idempotent: a previous run is removed first, so a test that died halfway
 * does not poison the next one.
 */
export function seedLegalFlowUser(options: SeedOptions = {}): void {
  const credits = options.creditsRemaining ?? LEGAL_TEST_PURCHASE.credits;
  const tosVersion = options.acceptedTosVersion;

  cleanupLegalFlowUser();

  execLocalSQLPiped(`
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      is_super_admin, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      is_sso_user, is_anonymous
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', '${LEGAL_TEST_USER.id}',
      'authenticated', 'authenticated', '${q(LEGAL_TEST_USER.email)}',
      crypt('${q(LEGAL_TEST_USER.password)}', gen_salt('bf')), NOW(),
      '{"provider": "email", "providers": ["email"]}'::jsonb,
      '{"name": "Legal Flow Test"}'::jsonb,
      NULL, NOW(), NOW(), '', '', '', '', false, false
    );
  `);

  // `account_status` defaults to 'pending', and a pending account is refused by
  // the beta gate with a 403 — before any of these flows can be reached. A
  // customer who bought credits is approved by definition.
  execLocalSQLPiped(`
    INSERT INTO public.user_profiles
      (id, tier, email, display_name, created_at, updated_at, role, account_status)
    VALUES ('${LEGAL_TEST_USER.id}', 'registered', '${q(LEGAL_TEST_USER.email)}',
            'Legal Flow Test', NOW(), NOW(), 'user', 'approved')
    ON CONFLICT (id) DO NOTHING;
  `);

  // `credits` is the balance itself — there is no total/used pair. The refund
  // service reads exactly this column (refund.service.ts readBalance).
  //
  // The unique key is (user_id, period_start_date), so a same-day rerun that
  // did not clean up would collide rather than reset. Upserting makes the seed
  // idempotent regardless of how the previous run ended.
  execLocalSQLPiped(`
    INSERT INTO public.bill_quota_balances
      (user_id, tier, credits, reserved_credits, created_at, updated_at)
    VALUES ('${LEGAL_TEST_USER.id}', 'registered', ${credits}, 0, NOW(), NOW())
    ON CONFLICT (user_id, period_start_date)
      DO UPDATE SET credits = EXCLUDED.credits, reserved_credits = 0;
  `);

  // The wording is read from the shipped constant, not retyped: the point of
  // storing it per purchase is that it matches what the customer was shown.
  const consentText = currentConsentText();

  execLocalSQLPiped(`
    INSERT INTO public.bill_credit_purchases (
      id, user_id, email_at_purchase, package_id, credits_purchased, price_cents,
      paid_total_cents, paid_tax_cents, paid_currency, paid_tax_inclusive,
      ls_order_number, payment_status, payment_reference,
      withdrawal_consent_given, withdrawal_consent_timestamp, withdrawal_consent_text,
      is_test_mode, created_at, updated_at
    ) VALUES (
      '${LEGAL_TEST_PURCHASE.id}', '${LEGAL_TEST_USER.id}', '${q(LEGAL_TEST_USER.email)}',
      'medium', ${LEGAL_TEST_PURCHASE.credits}, ${LEGAL_TEST_PURCHASE.paidTotalCents},
      ${LEGAL_TEST_PURCHASE.paidTotalCents}, ${LEGAL_TEST_PURCHASE.paidTaxCents}, 'EUR', true,
      ${LEGAL_TEST_PURCHASE.lsOrderNumber}, 'completed', 'e2e-legal-flow',
      true, NOW(), '${q(consentText)}',
      ${options.isTestMode ? 'true' : 'false'}, NOW(), NOW()
    );
  `);

  // The booking that granted the credits. Seeded because the ledger has to be
  // kept for eight years (§ 147 AO) and must survive account deletion. A test
  // asserting that it survives needs a row to survive.
  execLocalSQLPiped(`
    INSERT INTO public.bill_credit_ledger
      (user_id, ledger_type, amount_change, balance_before, balance_after, reason, created_at)
    VALUES ('${LEGAL_TEST_USER.id}', 'purchase', ${LEGAL_TEST_PURCHASE.credits}, 0,
            ${LEGAL_TEST_PURCHASE.credits}, '${LEDGER_SEED_REASON}', NOW());
  `);

  if (tosVersion) {
    execLocalSQLPiped(`
      INSERT INTO public.aud_tos_acceptances
        (user_id, email_at_acceptance, tos_version, accepted_at, ip_address, acceptance_method)
      VALUES ('${LEGAL_TEST_USER.id}', '${q(LEGAL_TEST_USER.email)}', '${q(tosVersion)}',
              NOW(), '127.0.0.1', 'checkbox');
    `);
  }
}

/**
 * Records the admin's acceptance of the current terms.
 *
 * Without it, the consent gate covers every admin screen with a modal that
 * cannot be dismissed — which is the gate working exactly as designed, and
 * exactly what stops a test from reaching the page behind it. In production the
 * operator would have accepted like anyone else.
 */
export function acceptTermsForAdmin(adminUserId: string, adminEmail: string): void {
  // Idempotent: the table has no unique key on (user_id, version), so a plain
  // insert would add a row per test run and quietly grow forever.
  execLocalSQLPiped(`
    DELETE FROM public.aud_tos_acceptances
      WHERE user_id = '${adminUserId}' AND tos_version = '${q(CURRENT_TOS_VERSION)}';
    INSERT INTO public.aud_tos_acceptances
      (user_id, email_at_acceptance, tos_version, accepted_at, ip_address, acceptance_method)
    VALUES ('${adminUserId}', '${q(adminEmail)}', '${q(CURRENT_TOS_VERSION)}',
            NOW(), '127.0.0.1', 'checkbox');
  `);
}

/**
 * Guard for the one action in this suite that reaches real inboxes.
 *
 * The notice goes to *everyone* who has not accepted the current terms. So
 * before any real send: record an acceptance for every account except the
 * test one, and verify that exactly the expected address remains. Throws
 * otherwise, rather than sending.
 */
export function isolateTestAccountForNotice(): void {
  execLocalSQLPiped(`
    INSERT INTO public.aud_tos_acceptances
      (user_id, email_at_acceptance, tos_version, accepted_at, ip_address, acceptance_method)
    SELECT p.id, p.email, '${q(CURRENT_TOS_VERSION)}', NOW(), '127.0.0.1', 'e2e-isolation'
    FROM public.user_profiles p
    WHERE p.id <> '${LEGAL_TEST_USER.id}'
      AND NOT EXISTS (
        SELECT 1 FROM public.aud_tos_acceptances a
        WHERE a.user_id = p.id AND a.tos_version = '${q(CURRENT_TOS_VERSION)}'
      );
  `);

  const remaining = queryLocalDB<{ email: string }>(
    `SELECT p.email FROM user_profiles p WHERE NOT EXISTS (SELECT 1 FROM aud_tos_acceptances a WHERE a.user_id = p.id AND a.tos_version = '${q(CURRENT_TOS_VERSION)}')`
  );

  const unexpected = remaining.filter((r) => r.email !== LEGAL_TEST_USER.email);
  if (unexpected.length > 0) {
    throw new Error(
      `Refusing to send: ${unexpected.length} account(s) other than the test user would be ` +
        `notified — ${unexpected.map((r) => r.email).join(', ')}`
    );
  }
  if (remaining.length === 0) {
    throw new Error('Nothing to send: the test account already accepted the current terms');
  }
}

/** Undoes isolateTestAccountForNotice — only the rows it added. */
export function releaseNoticeIsolation(): void {
  execLocalSQLPiped(
    `DELETE FROM public.aud_tos_acceptances WHERE acceptance_method = 'e2e-isolation';`
  );
}

/** The consent wording currently in force, as stored with a purchase. */
export function currentConsentText(): string {
  const versions = Object.keys(WITHDRAWAL_CONSENT_TEXTS).sort();
  const latest = versions[versions.length - 1];
  const entry = WITHDRAWAL_CONSENT_TEXTS[latest as keyof typeof WITHDRAWAL_CONSENT_TEXTS];
  return typeof entry === 'string' ? entry : (entry as { de: string }).de;
}

/**
 * Removes everything the flow may have created, in dependency order.
 *
 * Refund requests are deleted by email rather than by user id: they are
 * designed to survive the account with `user_id = NULL`, so deleting by id
 * would leave exactly the rows a rerun then trips over.
 */
export function cleanupLegalFlowUser(): void {
  execLocalSQLPiped(
    `DELETE FROM public.bill_refund_requests WHERE email_at_request = '${q(LEGAL_TEST_USER.email)}';`
  );
  execLocalSQLPiped(
    `DELETE FROM public.bill_credit_purchases WHERE email_at_purchase = '${q(LEGAL_TEST_USER.email)}';`
  );
  // By reason as well as by user id: the whole point of the ledger is that it
  // survives the account with `user_id = NULL`, so deleting only by id would
  // leave exactly the rows a rerun then counts twice.
  execLocalSQLPiped(
    `DELETE FROM public.bill_credit_ledger WHERE user_id = '${LEGAL_TEST_USER.id}' OR reason = '${LEDGER_SEED_REASON}';`
  );
  execLocalSQLPiped(
    `DELETE FROM public.aud_tos_acceptances WHERE email_at_acceptance = '${q(LEGAL_TEST_USER.email)}';`
  );
  execLocalSQLPiped(
    `DELETE FROM public.bill_quota_balances WHERE user_id = '${LEGAL_TEST_USER.id}';`
  );
  execLocalSQLPiped(`DELETE FROM public.user_profiles WHERE id = '${LEGAL_TEST_USER.id}';`);
  execLocalSQLPiped(`DELETE FROM auth.users WHERE id = '${LEGAL_TEST_USER.id}';`);
}

/** The refund request currently on file for the test account, if any. */
export function readRefundRequest(): {
  id: string;
  reason: string;
  status: string;
  refundable_cents: string;
  credits_at_request: string;
  user_id: string | null;
  received_at: string;
} | null {
  // Kept on one line: queryLocalDB passes the statement through `psql -c`,
  // which does not survive embedded newlines.
  const rows = queryLocalDB<{
    id: string;
    reason: string;
    status: string;
    refundable_cents: string;
    credits_at_request: string;
    user_id: string | null;
    received_at: string;
  }>(
    `SELECT id, reason, status, refundable_cents::text, credits_at_request::text, user_id, received_at::text FROM bill_refund_requests WHERE email_at_request = '${q(LEGAL_TEST_USER.email)}' ORDER BY created_at DESC LIMIT 1`
  );
  return rows[0] ?? null;
}

/** Credits currently left on the test account. */
export function readCreditsRemaining(): number {
  const raw = execLocalSQL(
    `SELECT credits::text FROM bill_quota_balances WHERE user_id = '${LEGAL_TEST_USER.id}'`
  );
  return raw ? Number(raw) : 0;
}
