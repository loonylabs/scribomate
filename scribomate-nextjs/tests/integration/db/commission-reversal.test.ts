/**
 * Partner commission follows the revenue that survived a refund.
 *
 * Commission used to be a one-way street: recorded on purchase, then
 * pending → approved → paid, with no way back. Refund the order and the
 * commission stayed payable — a partner could be paid for revenue that no
 * longer exists. It went unnoticed because no partner has ever been paid.
 *
 * The rule lives in a database trigger, so it only exists where the database
 * runs. There are already two refund paths and a third is planned; a stub would
 * prove nothing about whether the trigger fires for all of them.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const CHARGED = 1000;
const PERCENT = 20;

let admin: SupabaseClient;
let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let userId: string;
let purchaseId: string;
let partnerId: string;
let commissionId: string;

vi.setConfig({ testTimeout: 20000 });

// Probed at module level: describe.skipIf runs during collection, so a flag set
// in beforeAll would skip everything and still report success.
let reachable = false;
try {
  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, { auth: { persistSession: false } });
  const { error } = await admin.from('bill_quota_balances').select('id', { head: true }).limit(1);
  reachable = !error;
} catch {
  reachable = false;
}

// A user of this suite's own, only the anchor for the purchase row. Borrowing
// the lowest existing user_id could pick another suite's throwaway user, which
// that suite deletes mid-run. Outside the try: with the database up, a user
// that cannot be created must fail the file, not skip it.
if (reachable) {
  testUser = createEphemeralTestUser('commission-reversal', 0);
  userId = testUser.id;
  liveDb = true;
}

afterAll(() => {
  testUser?.cleanup();
});

async function seed(commissionStatus: 'pending' | 'approved' | 'paid' = 'pending') {
  const { data: partner, error: partnerError } = await admin
    .from('bill_partner_accounts')
    .insert({
      name: 'Reversal Test Partner',
      email: `reversal-${Date.now()}@example.com`,
      status: 'approved',
      default_commission_percent: PERCENT,
      payout_method: 'bank_transfer',
    })
    .select('id')
    .single();
  if (partnerError) throw new Error(`seed partner failed: ${partnerError.message}`);
  partnerId = partner!.id;

  const { data: purchase, error: purchaseError } = await admin
    .from('bill_credit_purchases')
    .insert({
      user_id: userId,
      package_id: 'starter',
      credits_purchased: 250_000,
      price_cents: CHARGED,
      paid_total_cents: CHARGED,
      paid_currency: 'EUR',
      payment_status: 'completed',
      is_test_mode: false,
    })
    .select('id')
    .single();
  if (purchaseError) throw new Error(`seed purchase failed: ${purchaseError.message}`);
  purchaseId = purchase!.id;

  const { data: commission, error: commissionError } = await admin
    .from('bill_partner_commissions')
    .insert({
      partner_id: partnerId,
      purchase_id: purchaseId,
      purchase_amount_cents: CHARGED,
      commission_percent: PERCENT,
      commission_amount_cents: (CHARGED * PERCENT) / 100,
      status: commissionStatus,
    })
    .select('id')
    .single();
  if (commissionError) throw new Error(`seed commission failed: ${commissionError.message}`);
  commissionId = commission!.id;
}

async function refundTo(cents: number) {
  const { error } = await admin
    .from('bill_credit_purchases')
    .update({ refunded_total_cents: cents })
    .eq('id', purchaseId);
  if (error) throw error;
}

async function commission() {
  const { data } = await admin
    .from('bill_partner_commissions')
    .select('status, commission_amount_cents, purchase_amount_cents, notes')
    .eq('id', commissionId)
    .single();
  return data!;
}

afterEach(async () => {
  if (!liveDb) return;
  await admin.from('bill_partner_commissions').delete().eq('id', commissionId);
  await admin.from('bill_credit_purchases').delete().eq('id', purchaseId);
  await admin.from('bill_partner_accounts').delete().eq('id', partnerId);
});

describe.skipIf(!liveDb)('commission reversal on refund', () => {
  beforeEach(async () => {
    if (!liveDb) return;
  });

  it('reverses the commission when the order is fully refunded', async () => {
    await seed();

    await refundTo(CHARGED);

    const result = await commission();
    expect(result.status).toBe('reversed');
    expect(result.commission_amount_cents).toBe(0);
  });

  it('shrinks the commission to the revenue that is left', async () => {
    await seed();

    await refundTo(400); // €4.00 back, €6.00 kept

    const result = await commission();
    expect(result.status).toBe('pending');
    expect(result.purchase_amount_cents).toBe(600);
    expect(result.commission_amount_cents).toBe(120); // 20% of 600
  });

  it('reverses an approved commission too — it is not yet paid out', async () => {
    await seed('approved');

    await refundTo(CHARGED);

    expect((await commission()).status).toBe('reversed');
  });

  it('leaves an already paid commission alone and annotates it', async () => {
    // The money has left. Reversing the row would only hide that a payout
    // happened for revenue that no longer exists.
    await seed('paid');

    await refundTo(CHARGED);

    const result = await commission();
    expect(result.status).toBe('paid');
    expect(result.commission_amount_cents).toBe(200);
    expect(result.notes).toContain('no longer exist');
  });

  it('does nothing when the refunded amount did not grow', async () => {
    await seed();
    await refundTo(400);

    // A second write with the same figure — a redelivered webhook, say.
    await refundTo(400);

    const result = await commission();
    expect(result.commission_amount_cents).toBe(120);
    // The note must not accumulate on every touch.
    expect(result.notes?.match(/Reduced after partial refund/g) ?? []).toHaveLength(1);
  });

  it('accumulates across successive partial refunds', async () => {
    await seed();

    await refundTo(400);
    await refundTo(700); // cumulative, as Lemon Squeezy reports it

    const result = await commission();
    expect(result.purchase_amount_cents).toBe(300);
    expect(result.commission_amount_cents).toBe(60);
  });
});
