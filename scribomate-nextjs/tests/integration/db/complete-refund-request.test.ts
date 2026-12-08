/**
 * complete_refund_request — settlement against a real database.
 *
 * The credit deduction has two possible authors: the order_refunded webhook,
 * and this function for the case where the webhook never arrived. Exactly one
 * must win. Mocks cannot prove that — the interesting behaviour is the row lock
 * and the arithmetic against live state — so this runs against local Supabase.
 *
 * Runs whenever the local database is reachable (no RUN_LOCAL_DB_TESTS gate),
 * skips otherwise:
 *
 *     npm test -- tests/integration/db/complete-refund-request.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const CREDITS = 250_000;
const CHARGED = 999;
const INITIAL_CREDITS = 1_000_000;

let admin: SupabaseClient;
let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let userId: string;
let balanceBefore = 0;
let purchaseId: string;
let requestId: string;

vi.setConfig({ testTimeout: 20000 });

// Probed at module level, not in beforeAll: `describe.skipIf` is evaluated
// while the file is being collected, long before any hook has run. Deciding
// there from a flag that beforeAll sets would skip every test even with the
// database up — and report the run as passed.
let reachable = false;
try {
  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, { auth: { persistSession: false } });
  const { error } = await admin.from('bill_quota_balances').select('id', { head: true }).limit(1);
  reachable = !error;
} catch {
  reachable = false;
}

// A user of this suite's own. It replaces a search through existing quota rows,
// which had two problems: a restored development database holds quota rows whose
// auth user no longer exists (bill_refund_requests.user_id references
// auth.users, so an orphan failed the constraint), and the pick moved the
// balance of whichever real account it found. Outside the try on purpose — if
// the database is up but the user cannot be created, the file must fail loudly
// rather than skip.
if (reachable) {
  testUser = createEphemeralTestUser('complete-refund', INITIAL_CREDITS);
  userId = testUser.id;
  balanceBefore = INITIAL_CREDITS;
  liveDb = true;
}

/** A completed purchase plus a pending request that claims all of it. */
async function seed(opts: { refundedTotalCents?: number; allocatedCents?: number } = {}) {
  const settledBefore = opts.refundedTotalCents ?? 0;
  const allocated = opts.allocatedCents ?? CHARGED - settledBefore;

  const { data: purchase, error: purchaseError } = await admin
    .from('bill_credit_purchases')
    .insert({
      user_id: userId,
      package_id: 'starter',
      credits_purchased: CREDITS,
      price_cents: CHARGED,
      paid_total_cents: CHARGED,
      paid_currency: 'EUR',
      payment_status: 'completed',
      refunded_total_cents: settledBefore,
      is_test_mode: false,
      ls_order_number: 99001,
    })
    .select('id')
    .single();

  if (purchaseError) throw new Error(`seed purchase failed: ${purchaseError.message}`);
  purchaseId = purchase!.id;

  const { data: request, error: requestError } = await admin
    .from('bill_refund_requests')
    .insert({
      user_id: userId,
      email_at_request: 'settlement-test@example.com',
      reason: 'account_deletion',
      credits_at_request: CREDITS,
      refundable_cents: allocated,
      currency: 'EUR',
      order_breakdown: [
        {
          purchaseId,
          lsOrderNumber: 99001,
          paidTotalCents: CHARGED,
          currency: 'EUR',
          allocatedCents: allocated,
          settledBeforeCents: settledBefore,
        },
      ],
      status: 'pending',
    })
    .select('id')
    .single();

  if (requestError) throw new Error(`seed request failed: ${requestError.message}`);
  requestId = request!.id;
}

async function complete() {
  const { data, error } = await admin.rpc('complete_refund_request', {
    p_request_id: requestId,
    p_processed_by: userId,
    p_refund_reference: 'ls-refund-123',
  });
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

async function currentBalance(): Promise<number> {
  const { data } = await admin
    .from('bill_quota_balances')
    .select('credits')
    .eq('user_id', userId)
    .maybeSingle();
  return data?.credits ?? 0;
}

afterEach(async () => {
  if (!liveDb) return;
  await admin.from('bill_refund_requests').delete().eq('id', requestId);
  // Scoped to this suite's user — unscoped, it deleted every refund_settlement
  // row in the database, the developer's included.
  await admin.from('bill_credit_ledger').delete().eq('ledger_type', 'refund_settlement').eq('user_id', userId);
  await admin.from('bill_credit_purchases').delete().eq('id', purchaseId);
  await admin.from('bill_quota_balances').update({ credits: balanceBefore }).eq('user_id', userId);
});

afterAll(() => {
  testUser?.cleanup();
});

describe.skipIf(!liveDb)('complete_refund_request', () => {
  beforeEach(async () => {
    if (!liveDb) return;
    await admin.from('bill_quota_balances').update({ credits: balanceBefore }).eq('user_id', userId);
  });

  it('books the credits when the webhook never arrived', async () => {
    await seed();

    const result = await complete();

    expect(result.success).toBe(true);
    expect(result.credits_deducted).toBe(CREDITS);
    expect(await currentBalance()).toBe(balanceBefore - CREDITS);
  });

  it('books nothing when the webhook already deducted', async () => {
    // The order already shows the full amount settled: the webhook ran between
    // filing and completing. Booking again would take the credits twice.
    await seed();
    await admin
      .from('bill_credit_purchases')
      .update({ refunded_total_cents: CHARGED })
      .eq('id', purchaseId);

    const result = await complete();

    expect(result.success).toBe(true);
    expect(result.credits_deducted).toBe(0);
    expect(await currentBalance()).toBe(balanceBefore);
  });

  it('books only the missing part when the webhook booked half', async () => {
    await seed();
    await admin
      .from('bill_credit_purchases')
      .update({ refunded_total_cents: 400 })
      .eq('id', purchaseId);

    const result = await complete();

    // 599 of 999 still missing → the same fraction of the package.
    expect(result.credits_deducted).toBe(Math.round(CREDITS * (599 / CHARGED)));
  });

  it('is idempotent — a second call books nothing', async () => {
    await seed();
    await complete();
    const balanceAfterFirst = await currentBalance();

    const second = await complete();

    // The request is closed, so the second call is refused outright.
    expect(second.success).toBe(false);
    expect(await currentBalance()).toBe(balanceAfterFirst);
  });

  it('marks the order refunded once it is fully settled', async () => {
    await seed();
    await complete();

    const { data } = await admin
      .from('bill_credit_purchases')
      .select('payment_status, refunded_total_cents')
      .eq('id', purchaseId)
      .single();

    expect(data!.payment_status).toBe('refunded');
    expect(data!.refunded_total_cents).toBe(CHARGED);
  });

  it('leaves a partially settled order open for later refunds', async () => {
    // Only €4.00 of €9.99 is claimed here; the rest must stay refundable.
    await seed({ allocatedCents: 400 });

    await complete();

    const { data } = await admin
      .from('bill_credit_purchases')
      .select('payment_status, refunded_total_cents')
      .eq('id', purchaseId)
      .single();

    expect(data!.payment_status).toBe('completed');
    expect(data!.refunded_total_cents).toBe(400);
  });

  it('closes the request with reference and processor', async () => {
    await seed();
    await complete();

    const { data } = await admin
      .from('bill_refund_requests')
      .select('status, refund_reference, processed_by, processed_at')
      .eq('id', requestId)
      .single();

    expect(data!.status).toBe('completed');
    expect(data!.refund_reference).toBe('ls-refund-123');
    expect(data!.processed_by).toBe(userId);
    expect(data!.processed_at).not.toBeNull();
  });

  it('refuses an unknown request instead of failing silently', async () => {
    await seed();
    const { data } = await admin.rpc('complete_refund_request', {
      p_request_id: '00000000-0000-0000-0000-000000000000',
      p_processed_by: userId,
    });
    const result = Array.isArray(data) ? data[0] : data;

    expect(result.success).toBe(false);
    expect(result.message).toContain('not found');
  });
});
