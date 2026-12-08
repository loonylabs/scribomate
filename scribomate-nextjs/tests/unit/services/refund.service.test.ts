/**
 * Refund calculation — the two claims, kept apart.
 *
 * A withdrawal (Widerruf) and a leftover-balance refund are different claims
 * with different maths, and conflating them pays the wrong amount:
 *
 *   withdrawal      → the full price of ONE order, regardless of what is left
 *                     on the balance (the withdrawal instruction provides no
 *                     compensation for use)
 *   leftover credit → min(balance, paid − already refunded), walked backwards
 *                     through the purchase history, pro rata per order
 *                     (terms § 13)
 *
 * The expensive failures guarded here are the ones that move real money:
 * counting orders that never carried any (test store, 100% coupons), paying
 * twice for something already refunded at Lemon Squeezy, and paying out free
 * promotional credit.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn(() => supabaseStub) }));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// ---------------------------------------------------------------------------
// Supabase double
// ---------------------------------------------------------------------------

interface PurchaseRow {
  id: string;
  user_id: string | null;
  credits_purchased: number;
  paid_total_cents: number | null;
  paid_currency: string | null;
  ls_order_number: number | null;
  is_test_mode: boolean;
  payment_status: string;
  refunded_total_cents: number;
  first_use_at: string | null;
  created_at: string;
}

interface RefundRow {
  purchase_id: string | null;
  refundable_cents: number;
  status: string;
}

let state: {
  credits: number | null;
  purchases: PurchaseRow[];
  refunds: RefundRow[];
};

/**
 * Chainable query double. Filters are deliberately NOT simulated — the stub
 * hands over every row and the service applies the exclusion rules itself. That
 * keeps the rules under test here instead of hiding them in a query string
 * where a stub would have to re-implement them to prove anything.
 */
function chainable(rows: unknown) {
  const target: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'in', 'order', 'limit', 'not']) {
    target[method] = () => target;
  }
  target.maybeSingle = async () => ({
    data: Array.isArray(rows) ? (rows[0] ?? null) : rows,
    error: null,
  });
  target.single = target.maybeSingle;
  target.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null });
  return target;
}

const supabaseStub = {
  from(table: string) {
    if (table === 'bill_quota_balances') {
      return chainable(state.credits === null ? [] : [{ credits: state.credits }]);
    }
    if (table === 'bill_credit_purchases') {
      return chainable(state.purchases);
    }
    if (table === 'bill_refund_requests') {
      return chainable(state.refunds.filter((r) => r.status === 'completed'));
    }
    throw new Error(`Unexpected table: ${table}`);
  },
};

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PKG_CREDITS = 250_000;
const PKG_CENTS = 999;

function purchase(overrides: Partial<PurchaseRow> = {}): PurchaseRow {
  return {
    id: 'purchase-1',
    user_id: 'user-1',
    credits_purchased: PKG_CREDITS,
    paid_total_cents: PKG_CENTS,
    paid_currency: 'EUR',
    ls_order_number: 1001,
    is_test_mode: false,
    payment_status: 'completed',
    refunded_total_cents: 0,
    first_use_at: null,
    created_at: '2026-07-01T10:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  state = { credits: 0, purchases: [], refunds: [] };
  vi.clearAllMocks();
});

async function service() {
  const mod = await import('@/lib/services/billing/refund.service');
  return mod.refundService;
}

// ---------------------------------------------------------------------------
// Leftover balance
// ---------------------------------------------------------------------------

describe('calculateRemainingCreditRefund', () => {
  it('returns nothing when the user never bought anything', async () => {
    state.credits = 50_000; // free starter credit

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.orderBreakdown).toEqual([]);
    expect(result.rejectionReason).toBe('no_paid_purchases');
  });

  it('refunds the full order when nothing was spent', async () => {
    state.credits = PKG_CREDITS;
    state.purchases = [purchase()];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS);
    expect(result.currency).toBe('EUR');
    expect(result.orderBreakdown).toEqual([
      expect.objectContaining({
        purchaseId: 'purchase-1',
        lsOrderNumber: 1001,
        allocatedCents: PKG_CENTS,
      }),
    ]);
  });

  it('refunds pro rata when part of the credits were spent', async () => {
    state.credits = PKG_CREDITS / 2;
    state.purchases = [purchase()];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(Math.round(PKG_CENTS / 2));
  });

  it('caps at what was actually paid — free credit is never paid out', async () => {
    // Terms § 13: promotional credit is not refundable. The balance exceeds
    // everything ever bought, so the surplus must not turn into money.
    state.credits = PKG_CREDITS + 500_000;
    state.purchases = [purchase()];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS);
  });

  it('walks the history backwards, newest order first', async () => {
    // Only one package worth of credits is left, so it must be attributed to
    // the newest order and the older one left untouched.
    state.credits = PKG_CREDITS;
    state.purchases = [
      purchase({ id: 'older', ls_order_number: 1001, created_at: '2026-06-01T10:00:00Z' }),
      purchase({ id: 'newer', ls_order_number: 1002, created_at: '2026-07-01T10:00:00Z' }),
    ];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS);
    expect(result.orderBreakdown).toHaveLength(1);
    expect(result.orderBreakdown[0].purchaseId).toBe('newer');
  });

  it('spreads across orders when the balance exceeds the newest one', async () => {
    state.credits = PKG_CREDITS + PKG_CREDITS / 2;
    state.purchases = [
      purchase({ id: 'older', ls_order_number: 1001, created_at: '2026-06-01T10:00:00Z' }),
      purchase({ id: 'newer', ls_order_number: 1002, created_at: '2026-07-01T10:00:00Z' }),
    ];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS + Math.round(PKG_CENTS / 2));
    expect(result.orderBreakdown.map((o) => o.purchaseId)).toEqual(['newer', 'older']);
  });

  it('ignores test-store orders', async () => {
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ is_test_mode: true })];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.rejectionReason).toBe('no_paid_purchases');
  });

  it('ignores 100% coupon orders that never reached the payment provider', async () => {
    // These bypass Lemon Squeezy entirely: is_test_mode is false, but no money
    // moved and paid_total_cents was never filled.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ paid_total_cents: null, paid_currency: null })];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.rejectionReason).toBe('no_paid_purchases');
  });

  it('ignores orders already refunded at Lemon Squeezy', async () => {
    // The webhook set payment_status and already deducted the credits. Counting
    // the order again would pay for it twice.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ payment_status: 'refunded' })];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(0);
  });

  it('subtracts what an earlier request already paid back for the same order', async () => {
    state.credits = PKG_CREDITS;
    state.purchases = [purchase()];
    state.refunds = [{ purchase_id: 'purchase-1', refundable_cents: 400, status: 'completed' }];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS - 400);
  });

  it('subtracts a refund issued straight in the Lemon Squeezy dashboard', async () => {
    // No request of ours exists — the operator refunded €4 in the dashboard and
    // the webhook recorded it on the order. Without reading that, we would pay
    // the same €4 a second time.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ refunded_total_cents: 400 })];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS - 400);
  });

  it('counts one refund once when both records describe it', async () => {
    // The normal course: our request completed AND the webhook wrote the order.
    // Adding both would understate what is still owed — take the larger.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ refunded_total_cents: 400 })];
    state.refunds = [{ purchase_id: 'purchase-1', refundable_cents: 400, status: 'completed' }];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS - 400);
  });

  it('trusts the higher record when the two disagree', async () => {
    // Money moved but the webhook never arrived, so the order still shows less
    // than the completed request. The request is the truth here.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ refunded_total_cents: 100 })];
    state.refunds = [{ purchase_id: 'purchase-1', refundable_cents: 400, status: 'completed' }];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(PKG_CENTS - 400);
  });

  it('clamps a negative balance to zero', async () => {
    // Negative balances are permitted (a job may overshoot its reservation).
    // They must never produce a negative or inverted refund.
    state.credits = -5_000;
    state.purchases = [purchase()];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.creditsRemaining).toBe(0);
  });

  it('carries the currency of the order, not a hardcoded EUR', async () => {
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ paid_currency: 'USD' })];

    const result = await (await service()).calculateRemainingCreditRefund('user-1');

    expect(result.currency).toBe('USD');
  });
});

// ---------------------------------------------------------------------------
// Withdrawal
// ---------------------------------------------------------------------------

describe('calculateWithdrawalRefund', () => {
  it('refunds the full order price regardless of how much is left', async () => {
    // The decisive difference from the leftover-balance path: the withdrawal
    // instruction promises "all payments received", with no deduction for use.
    state.credits = 1_000;
    state.purchases = [purchase()];

    const result = await (await service()).calculateWithdrawalRefund('purchase-1', 'user-1');

    expect(result.refundableCents).toBe(PKG_CENTS);
    expect(result.orderBreakdown).toHaveLength(1);
    expect(result.orderBreakdown[0].allocatedCents).toBe(PKG_CENTS);
  });

  it('rejects once the credits have been used', async () => {
    // § 356 Abs. 5 BGB: the right lapses with the first use of the digital
    // content. Reject openly rather than silently paying a reduced amount.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ first_use_at: '2026-07-02T08:00:00Z' })];

    const result = await (await service()).calculateWithdrawalRefund('purchase-1', 'user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.rejectionReason).toBe('withdrawal_right_expired');
  });

  it('rejects an order that carried no money', async () => {
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ is_test_mode: true })];

    const result = await (await service()).calculateWithdrawalRefund('purchase-1', 'user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.rejectionReason).toBe('purchase_not_refundable');
  });

  it('subtracts an earlier partial refund on the same order', async () => {
    state.credits = PKG_CREDITS;
    state.purchases = [purchase()];
    state.refunds = [{ purchase_id: 'purchase-1', refundable_cents: 200, status: 'completed' }];

    const result = await (await service()).calculateWithdrawalRefund('purchase-1', 'user-1');

    expect(result.refundableCents).toBe(PKG_CENTS - 200);
  });

  it('reports an unknown order rather than guessing', async () => {
    const result = await (await service()).calculateWithdrawalRefund('does-not-exist', 'user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.rejectionReason).toBe('purchase_not_refundable');
  });

  it('treats an order of another customer exactly like an unknown one', async () => {
    // The order id arrives in the request body. Without an owner check any
    // logged-in user could file a withdrawal against someone else's order —
    // found 2026-10-15. Same answer as "unknown", so the response does not
    // confirm that the id exists.
    state.credits = PKG_CREDITS;
    state.purchases = [purchase({ user_id: 'someone-else' })];

    const result = await (await service()).calculateWithdrawalRefund('purchase-1', 'user-1');

    expect(result.refundableCents).toBe(0);
    expect(result.rejectionReason).toBe('purchase_not_refundable');
  });
});
