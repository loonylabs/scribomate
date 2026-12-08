/**
 * Refunds reverse in proportion to what this event actually added.
 *
 * Verified against the Lemon Squeezy test store on 2026-08-01 by issuing two
 * partial refunds on one order (€4.00, then €2.00 of €9.99) and reading the
 * delivered payloads:
 *
 *   - `refunded_amount` is CUMULATIVE: 400, then 600. Never 200.
 *   - a partial refund keeps `refunded: false` and `refunded_at: null`; only
 *     `status` changes, to 'partial_refund'. Detecting a refund via `refunded`
 *     would miss it entirely.
 *
 * Both bugs guarded here cost the customer real credits. Deducting from the
 * cumulative figure reverses 60% of the package on the second event although
 * 40% was already gone. And marking a partially refunded order 'refunded' hides
 * it from the refund calculation, which only considers completed orders — the
 * part still paid for would quietly become unrefundable.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const updateSpy = vi.fn();
const rpcSpy = vi.fn();

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn(() => ({})) }));

vi.mock('@/shared/config/credit-packages.config', () => {
  const pkg = {
    id: 'pkg-starter',
    display_name: 'Starter',
    credit_amount: 250_000,
    price_cents: 999,
    currency: 'EUR',
    display_savings_percent: 0,
    order: 1,
  };
  return {
    getCreditPackageById: vi.fn((id: string) => (id === 'pkg-starter' ? pkg : null)),
    CREDIT_PACKAGES: [pkg],
  };
});

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/lemon-squeezy', () => ({
  initLemonSqueezy: vi.fn(),
  createCheckout: vi.fn(),
  getStoreId: vi.fn(() => 1),
}));

vi.mock('@/lib/config/featureFlags', () => ({
  isFeatureEnabled: vi.fn(() => true),
  arePaymentsLive: vi.fn(() => true),
}));

const CREDITS = 250_000;
const CHARGED = 999;

function makeSupabaseStub(overrides: Record<string, unknown> = {}) {
  const purchaseRow = {
    id: 'purchase-1',
    user_id: 'user-1',
    package_id: 'pkg-starter',
    credits_purchased: CREDITS,
    coupon_id: null,
    price_cents: CHARGED,
    paid_total_cents: CHARGED,
    payment_status: 'completed',
    refunded_total_cents: 0,
    ...overrides,
  };

  const builder: Record<string, unknown> = {};
  const chain = () => builder;

  Object.assign(builder, {
    select: vi.fn(chain),
    eq: vi.fn(chain),
    order: vi.fn(chain),
    limit: vi.fn(chain),
    single: vi.fn(async () => ({ data: purchaseRow, error: null })),
    update: vi.fn((values: Record<string, unknown>) => {
      updateSpy(values);
      return builder;
    }),
    insert: vi.fn(chain),
  });

  return {
    from: vi.fn(() => builder),
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      rpcSpy(name, args);
      return { data: [{ success: true, new_balance: 0, ledger_id: 42 }], error: null };
    }),
  };
}

function lsRefund(overrides: Record<string, unknown> = {}) {
  return {
    order_id: 'order-9',
    order_item_id: '1',
    customer_id: 'cust-1',
    product_id: 'prod-1',
    variant_id: 'var-1',
    identifier: 'LS-9',
    status: 'refunded',
    subtotal: CHARGED,
    discount_total: 0,
    tax: 0,
    total: CHARGED,
    currency: 'EUR',
    created_at: '2026-07-31T12:00:00Z',
    ...overrides,
  };
}

async function refund(
  ls: Record<string, unknown>,
  purchaseOverrides: Record<string, unknown> = {}
) {
  const { PurchaseService } = await import('@/lib/services/billing/purchase.service');
  const service = new PurchaseService();
  // @ts-expect-error — injecting the stub client for the test
  service.supabase = makeSupabaseStub(purchaseOverrides);
  // @ts-expect-error — lsData is shaped by the caller above
  await service.refundPurchaseFromLemonSqueezy('user-1', 'purchase-1', ls);
}

function deductedCredits() {
  const call = rpcSpy.mock.calls.find(([name]) => name === 'add_credits_to_user');
  return (call?.[1] as { p_credits_amount: number } | undefined)?.p_credits_amount;
}

function writtenStatus() {
  return updateSpy.mock.calls
    .map((c) => c[0] as Record<string, unknown>)
    .find((v) => 'payment_status' in v)?.payment_status;
}

function writtenRefundedTotal() {
  return updateSpy.mock.calls
    .map((c) => c[0] as Record<string, unknown>)
    .find((v) => 'refunded_total_cents' in v)?.refunded_total_cents;
}

beforeEach(() => {
  updateSpy.mockClear();
  rpcSpy.mockClear();
});

describe('refundPurchaseFromLemonSqueezy', () => {
  it('reverses the whole package on a full refund', async () => {
    await refund(lsRefund({ refunded_amount: CHARGED }));

    expect(deductedCredits()).toBe(-CREDITS);
    expect(writtenStatus()).toBe('refunded');
  });

  it('reverses only the refunded share on a partial refund', async () => {
    // €4.00 of €9.99 back → the same fraction of the credits, nothing more.
    await refund(lsRefund({ refunded_amount: 400 }));

    expect(deductedCredits()).toBe(-Math.round(CREDITS * (400 / CHARGED)));
  });

  it('keeps a partially refunded order visible to later refunds', async () => {
    // Not 'refunded': the customer still paid for the remainder, and the
    // refund calculation only looks at completed orders.
    await refund(lsRefund({ refunded_amount: 400 }));

    expect(writtenStatus()).toBe('completed');
  });

  it('reverses everything when the amount is absent', async () => {
    // Pre-2026-07 behaviour, and the safe reading of a refund event that omits
    // the field: assume the whole order came back.
    await refund(lsRefund());

    expect(deductedCredits()).toBe(-CREDITS);
    expect(writtenStatus()).toBe('refunded');
  });

  it('never deducts more than the package, even if the amount exceeds the charge', async () => {
    await refund(lsRefund({ refunded_amount: 5_000 }));

    expect(deductedCredits()).toBe(-CREDITS);
  });

  it('falls back to the event total when the order predates paid_total_cents', async () => {
    await refund(lsRefund({ refunded_amount: 400, total: CHARGED }), { paid_total_cents: null });

    expect(deductedCredits()).toBe(-Math.round(CREDITS * (400 / CHARGED)));
  });

  it('does not touch the balance for an order already fully refunded', async () => {
    await refund(lsRefund({ refunded_amount: CHARGED }), { payment_status: 'refunded' });

    expect(rpcSpy.mock.calls.filter(([n]) => n === 'add_credits_to_user')).toHaveLength(0);
  });

  it('reverses only the delta on a second partial refund', async () => {
    // The decisive case. Lemon Squeezy reports 600 after refunds of €4 and €2;
    // 400 is already settled, so this event is worth €2 — not €6.
    await refund(lsRefund({ refunded_amount: 600 }), { refunded_total_cents: 400 });

    expect(deductedCredits()).toBe(-Math.round(CREDITS * (200 / CHARGED)));
    expect(writtenRefundedTotal()).toBe(600);
    expect(writtenStatus()).toBe('completed');
  });

  it('ignores a redelivered event that adds nothing', async () => {
    // Same cumulative figure as already settled: nothing new came back.
    await refund(lsRefund({ refunded_amount: 400 }), { refunded_total_cents: 400 });

    expect(rpcSpy.mock.calls.filter(([n]) => n === 'add_credits_to_user')).toHaveLength(0);
  });

  it('closes the order once the partials add up to the full amount', async () => {
    // €5.99 on top of €4.00 settles the whole €9.99 — two halves make a whole.
    await refund(lsRefund({ refunded_amount: CHARGED }), { refunded_total_cents: 400 });

    expect(writtenStatus()).toBe('refunded');
    expect(writtenRefundedTotal()).toBe(CHARGED);
  });

  it('records the settled total on a first full refund', async () => {
    await refund(lsRefund({ refunded_amount: CHARGED }));

    expect(writtenRefundedTotal()).toBe(CHARGED);
  });
});
