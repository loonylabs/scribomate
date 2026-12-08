/**
 * Recording of actually-paid amounts on purchase confirmation.
 *
 * Regression guard for 2026-07-30: purchases stored only `price_cents`, the
 * amount our own config computed at checkout. Lemon Squeezy is the merchant of
 * record and determines the real amount including the buyer's VAT, so receipts
 * and refunds must use what it reports — not what we predicted.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const updateSpy = vi.fn();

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

/**
 * Minimal Supabase double: records what `update()` was called with and returns
 * a stored purchase row from `single()`.
 */
function makeSupabaseStub() {
  const purchaseRow = {
    id: 'purchase-1',
    user_id: 'user-1',
    package_id: 'pkg-starter',
    credits_purchased: 250_000,
    coupon_id: null,
    price_cents: 999,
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
    rpc: vi.fn(async () => ({
      data: [{ success: true, new_balance: 250_000, ledger_id: 42 }],
      error: null,
    })),
  };
}

describe('confirmPurchaseFromLemonSqueezy', () => {
  beforeEach(() => {
    updateSpy.mockClear();
  });

  it('stores the amount Lemon Squeezy reports, not the amount we expected', async () => {
    const { PurchaseService } = await import('@/lib/services/billing/purchase.service');
    const service = new PurchaseService();
    // @ts-expect-error — injecting the stub client for the test
    service.supabase = makeSupabaseStub();

    await service.confirmPurchaseFromLemonSqueezy('user-1', 'purchase-1', {
      order_id: 'order-9',
      order_item_id: '1',
      customer_id: 'cust-1',
      product_id: 'prod-1',
      variant_id: 'var-1',
      identifier: 'LS-9',
      status: 'paid',
      subtotal: 839,
      discount_total: 0,
      tax: 160,
      total: 999,
      currency: 'EUR',
      created_at: '2026-07-30T12:00:00Z',
      order_number: 1234540,
      tax_rate: '19.00',
      tax_name: 'VAT',
      tax_inclusive: true,
      test_mode: false,
    });

    const completion = updateSpy.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((v) => v.payment_status === 'completed');

    expect(completion).toMatchObject({
      paid_total_cents: 999,
      paid_tax_cents: 160,
      paid_currency: 'EUR',
      paid_tax_rate: 19,
      paid_tax_inclusive: true,
      ls_order_number: 1234540,
      is_test_mode: false,
    });
  });

  it('leaves the tax rate null when Lemon Squeezy reported none', async () => {
    // A stored 0 would assert "verified 0% tax"; absent means we were not told.
    const { PurchaseService } = await import('@/lib/services/billing/purchase.service');
    const service = new PurchaseService();
    // @ts-expect-error — injecting the stub client for the test
    service.supabase = makeSupabaseStub();

    await service.confirmPurchaseFromLemonSqueezy('user-1', 'purchase-1', {
      order_id: 'order-10',
      order_item_id: '1',
      customer_id: 'cust-1',
      product_id: 'prod-1',
      variant_id: 'var-1',
      identifier: 'LS-10',
      status: 'paid',
      subtotal: 999,
      discount_total: 0,
      tax: 0,
      total: 999,
      currency: 'EUR',
      created_at: '2026-07-30T12:00:00Z',
    });

    const completion = updateSpy.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((v) => v.payment_status === 'completed');

    expect(completion?.paid_tax_rate).toBeNull();
    expect(completion?.paid_tax_inclusive).toBeNull();
  });

  it('flags test-store orders so they are never counted as revenue', async () => {
    const { PurchaseService } = await import('@/lib/services/billing/purchase.service');
    const service = new PurchaseService();
    // @ts-expect-error — injecting the stub client for the test
    service.supabase = makeSupabaseStub();

    await service.confirmPurchaseFromLemonSqueezy('user-1', 'purchase-1', {
      order_id: 'order-11',
      order_item_id: '1',
      customer_id: 'cust-1',
      product_id: 'prod-1',
      variant_id: 'var-1',
      identifier: 'LS-11',
      status: 'paid',
      subtotal: 999,
      discount_total: 0,
      tax: 0,
      total: 999,
      currency: 'EUR',
      created_at: '2026-07-30T12:00:00Z',
      test_mode: true,
    });

    const completion = updateSpy.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((v) => v.payment_status === 'completed');

    expect(completion?.is_test_mode).toBe(true);
  });
});
