/**
 * Lemon Squeezy refund webhook — first tests for this endpoint.
 *
 * This is the place where a refund actually removes credits, so it decides
 * whether a customer is charged back correctly. It had no test coverage at all,
 * which mattered little while nothing depended on it and matters a lot now that
 * the refund flow settles against what this handler booked.
 *
 * Fixtures mirror a real payload read from the Lemon Squeezy dashboard on
 * 2026-07-31 (test store, order 1234533): amounts in cents, `test_mode` present
 * in both `meta` and `data.attributes`, and `custom_data` carrying purchase_id
 * and user_id. Notably the order attributes also carry `refunded_amount` — how
 * much was actually sent back, which need not be the full order.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { NextRequest } from 'next/server';

const WEBHOOK_SECRET = 'test-webhook-secret';

const refundSpy = vi.fn().mockResolvedValue({ success: true, newBalance: 0 });
const confirmSpy = vi.fn().mockResolvedValue({ success: true, newBalance: 0 });

vi.mock('@/lib/lemon-squeezy', () => ({
  getWebhookSecret: vi.fn(() => WEBHOOK_SECRET),
}));

vi.mock('@/lib/lemon-squeezy/affiliates', () => ({
  syncAffiliateWithCoupon: vi.fn(),
}));

vi.mock('@/lib/email/sendOrderConfirmation', () => ({
  sendOrderConfirmation: vi.fn(),
}));

// Real classes, not vi.fn factories: the handler calls `new PurchaseService()`,
// and an arrow-function factory is not constructible.
vi.mock('@/lib/services/billing', () => ({
  PurchaseService: class {
    refundPurchaseFromLemonSqueezy = refundSpy;
    confirmPurchaseFromLemonSqueezy = confirmSpy;
    getPurchaseById = vi.fn().mockResolvedValue({ payment_status: 'pending' });
  },
  ReferralService: class {},
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const PURCHASE_ID = '45988408-eb22-492b-9472-c4e843dda5ea';
const USER_ID = '00000000-0000-4000-8000-000000000104';

/** Shaped after the real dashboard payload; only the refund fields vary. */
function refundPayload(
  overrides: { refundedAmount?: number; total?: number; customData?: object | null } = {}
) {
  const total = overrides.total ?? 999;
  return {
    data: {
      id: '9035840',
      type: 'orders',
      attributes: {
        identifier: '5b6a3d1e-0000-4a2b-9f11-2c3d4e5f6a7b',
        order_number: 1234533,
        status: 'refunded',
        subtotal: total,
        discount_total: 0,
        tax: 0,
        total,
        currency: 'EUR',
        created_at: '2026-07-23T16:41:50.000000Z',
        user_email: 'buyer@example.com',
        user_name: 'Test Buyer',
        test_mode: true,
        refunded: true,
        refunded_at: '2026-07-31T09:00:00.000000Z',
        refunded_amount: overrides.refundedAmount ?? total,
        first_order_item: {
          id: 8811,
          order_id: 9035840,
          product_id: 55,
          variant_id: 66,
          product_name: 'Starter',
          variant_name: 'Default',
        },
      },
      relationships: { customer: { data: { type: 'customers', id: '4711' } } },
    },
    meta: {
      test_mode: true,
      event_name: 'order_refunded',
      webhook_id: 'a254317a-1322-4f04-924d-508cfc6d68f9',
      custom_data:
        overrides.customData === null
          ? undefined
          : (overrides.customData ?? {
              user_id: USER_ID,
              package_id: 'starter',
              purchase_id: PURCHASE_ID,
            }),
    },
  };
}

function sign(body: string, secret = WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function request(payload: unknown, signature?: string) {
  const body = JSON.stringify(payload);
  return new NextRequest('http://localhost:3000/api/lemon-squeezy/webhook', {
    method: 'POST',
    headers: { 'X-Signature': signature ?? sign(body), 'Content-Type': 'application/json' },
    body,
  });
}

async function post(req: NextRequest) {
  const { POST } = await import('@/app/api/lemon-squeezy/webhook/route');
  return POST(req);
}

beforeEach(() => {
  vi.clearAllMocks();
  refundSpy.mockResolvedValue({ success: true, newBalance: 0 });
});

describe('order_refunded webhook', () => {
  it('books the refund exactly once', async () => {
    const response = await post(request(refundPayload()));

    expect(response.status).toBe(200);
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy).toHaveBeenCalledWith(
      USER_ID,
      PURCHASE_ID,
      expect.objectContaining({ total: 999, currency: 'EUR' }),
      expect.objectContaining({ email: 'buyer@example.com' })
    );
  });

  it('rejects a forged signature without touching the balance', async () => {
    const payload = refundPayload();
    const response = await post(request(payload, sign(JSON.stringify(payload), 'wrong-secret')));

    expect(response.status).toBe(401);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it('rejects a missing signature', async () => {
    const body = JSON.stringify(refundPayload());
    const req = new NextRequest('http://localhost:3000/api/lemon-squeezy/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    const response = await post(req);

    expect(response.status).toBe(401);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it('does not guess when custom_data is missing', async () => {
    // Without purchase_id there is no way to tell which order to reverse.
    // Acknowledge so Lemon Squeezy stops retrying, but touch nothing.
    const response = await post(request(refundPayload({ customData: null })));

    expect(response.status).toBe(200);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it('passes the refunded amount through, not just the order total', async () => {
    // Lemon Squeezy can send back part of an order. `refunded_amount` is the
    // sum that actually moved; deducting a full package for a partial refund
    // would push the customer into a debt they never incurred.
    const response = await post(request(refundPayload({ refundedAmount: 400, total: 999 })));

    expect(response.status).toBe(200);
    expect(refundSpy).toHaveBeenCalledWith(
      USER_ID,
      PURCHASE_ID,
      expect.objectContaining({ total: 999, refunded_amount: 400 }),
      expect.anything()
    );
  });
});
