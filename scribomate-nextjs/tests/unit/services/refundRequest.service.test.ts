/**
 * Filing a refund request — which prior refunds may block a new one.
 *
 * Two different claims share this table, and only one of them is tied to a
 * single order:
 *
 *   withdrawal      → belongs to ONE order. Paying it twice for the same order
 *                     is real money out the door, so a settled request for that
 *                     order must block a second one.
 *   leftover credit → belongs to the balance, not to any order. Double payment
 *                     is already impossible here: the amount is derived from
 *                     what each order still has outstanding (refund.service).
 *
 * Conflating them costs the customer their claim: found 2026-08-02 in the Weg-3
 * walkthrough, where a completed withdrawal from the day before silently
 * blocked a deletion refund — while the UI reported "we will be in touch within
 * 14 days".
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn(() => supabaseStub) }));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/services/billing/refund.service', () => ({
  refundService: {
    calculateRemainingCreditRefund: vi.fn(async () => calculation),
    calculateWithdrawalRefund: vi.fn(async () => calculation),
  },
}));

interface StoredRequest {
  id: string;
  user_id: string | null;
  email_at_request: string;
  purchase_id: string | null;
  status: string;
  reason: string;
}

let stored: StoredRequest[];
let inserted: Record<string, unknown>[];
let calculation: {
  refundableCents: number;
  currency: string;
  creditsRemaining: number;
  orderBreakdown: unknown[];
};

/**
 * Applies the eq/in filters for real. The defect under test lives in *which*
 * filters the service sets, so a stub that ignores them would pass either way.
 */
function queryDouble() {
  const filters: Array<(r: StoredRequest) => boolean> = [];

  const rows = () => stored.filter((r) => filters.every((f) => f(r)));

  const api: Record<string, unknown> = {
    select: () => api,
    order: () => api,
    limit: () => api,
    eq: (column: string, value: unknown) => {
      filters.push((r) => (r as unknown as Record<string, unknown>)[column] === value);
      return api;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((r) => values.includes((r as unknown as Record<string, unknown>)[column]));
      return api;
    },
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    single: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null }),
    insert: (row: Record<string, unknown>) => {
      inserted.push(row);
      const created = { id: 'new-request', ...row } as unknown as StoredRequest;
      return {
        select: () => ({ single: async () => ({ data: created, error: null }) }),
      };
    },
  };

  return api;
}

const supabaseStub = { from: () => queryDouble() };

const { refundRequestService } = await import(
  '@/lib/services/billing/refundRequest.service'
);

const USER = 'user-1';
const EMAIL = 'kunde@example.com';

beforeEach(() => {
  stored = [];
  inserted = [];
  calculation = {
    refundableCents: 1998,
    currency: 'EUR',
    creditsRemaining: 999_372,
    orderBreakdown: [],
  };
});

describe('refundRequestService.create', () => {
  it('checks a withdrawal against the order of the requesting user, not any order', async () => {
    const { refundService } = await import('@/lib/services/billing/refund.service');

    await refundRequestService.create({
      userId: USER,
      email: EMAIL,
      reason: 'withdrawal',
      purchaseId: 'order-a',
    });

    expect(refundService.calculateWithdrawalRefund).toHaveBeenCalledWith('order-a', USER);
  });

  it('files a leftover-credit claim even though an unrelated withdrawal was settled', async () => {
    stored.push({
      id: 'old',
      user_id: USER,
      email_at_request: EMAIL,
      purchase_id: 'order-a',
      status: 'completed',
      reason: 'withdrawal',
    });

    const result = await refundRequestService.create({
      userId: USER,
      email: EMAIL,
      reason: 'account_deletion',
    });

    expect(result.created).toBe(true);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ reason: 'account_deletion', refundable_cents: 1998 });
  });

  it('refuses a second withdrawal for an order already settled', async () => {
    stored.push({
      id: 'old',
      user_id: USER,
      email_at_request: EMAIL,
      purchase_id: 'order-a',
      status: 'completed',
      reason: 'withdrawal',
    });

    const result = await refundRequestService.create({
      userId: USER,
      email: EMAIL,
      reason: 'withdrawal',
      purchaseId: 'order-a',
    });

    expect(result.created).toBe(false);
    expect(result.reason).toBe('already_refunded');
    expect(inserted).toHaveLength(0);
  });

  it('allows a withdrawal for a different order than the one settled', async () => {
    stored.push({
      id: 'old',
      user_id: USER,
      email_at_request: EMAIL,
      purchase_id: 'order-a',
      status: 'completed',
      reason: 'withdrawal',
    });

    const result = await refundRequestService.create({
      userId: USER,
      email: EMAIL,
      reason: 'withdrawal',
      purchaseId: 'order-b',
    });

    expect(result.created).toBe(true);
  });

  it('still refuses while a request of the same user is open', async () => {
    stored.push({
      id: 'open',
      user_id: USER,
      email_at_request: EMAIL,
      purchase_id: null,
      status: 'pending',
      reason: 'account_deletion',
    });

    const result = await refundRequestService.create({
      userId: USER,
      email: EMAIL,
      reason: 'account_deletion',
    });

    expect(result.created).toBe(false);
    expect(result.reason).toBe('already_open');
    expect(inserted).toHaveLength(0);
  });

  it('creates nothing when there is nothing left to refund', async () => {
    calculation = { refundableCents: 0, currency: 'EUR', creditsRemaining: 0, orderBreakdown: [] };

    const result = await refundRequestService.create({
      userId: USER,
      email: EMAIL,
      reason: 'account_deletion',
    });

    expect(result.created).toBe(false);
    expect(result.reason).toBe('nothing_refundable');
  });
});
