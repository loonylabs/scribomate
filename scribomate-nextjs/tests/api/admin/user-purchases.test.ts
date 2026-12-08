/**
 * Admin view of a user's orders.
 *
 * This list is what an operator picks from when filing a withdrawal by hand, so
 * two things have to hold. It is admin-only — it exposes another person's
 * payment history. And it must not hide orders: a test-mode purchase is flagged
 * rather than filtered, and a legacy row without `paid_total_cents` falls back
 * to the catalogue price instead of showing nothing.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const requireAdminMock = vi.fn();
const orderMock = vi.fn();

vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: requireAdminMock,
  getUserRole: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: orderMock,
    })),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const FORBIDDEN = new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const request = () => new NextRequest('http://localhost/api/admin/users/u-1/purchases');

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue(null);
  orderMock.mockResolvedValue({ data: [], error: null });
});

describe('GET /api/admin/users/[id]/purchases', () => {
  it('refuses anyone who is not an admin', async () => {
    requireAdminMock.mockResolvedValue(FORBIDDEN);
    const { GET } = await import('@/app/api/admin/users/[id]/purchases/route');

    const response = await GET(request(), params('u-1'));

    expect(response.status).toBe(403);
    expect(orderMock).not.toHaveBeenCalled();
  });

  it('reports what was actually paid, and what already went back', async () => {
    orderMock.mockResolvedValue({
      data: [
        {
          id: 'p-1',
          ls_order_number: 1234528,
          package_id: 'medium',
          credits_purchased: 500,
          price_cents: 999,
          paid_total_cents: 999,
          paid_currency: 'EUR',
          refunded_total_cents: 600,
          is_test_mode: true,
          created_at: '2026-07-30T10:00:00Z',
        },
      ],
      error: null,
    });
    const { GET } = await import('@/app/api/admin/users/[id]/purchases/route');

    const body = await (await GET(request(), params('u-1'))).json();

    expect(body.purchases).toHaveLength(1);
    expect(body.purchases[0].paidTotalCents).toBe(999);
    expect(body.purchases[0].refundedTotalCents).toBe(600);
    // Flagged, not filtered — an omitted order looks like data loss.
    expect(body.purchases[0].isTestMode).toBe(true);
  });

  it('falls back to the catalogue price on rows recorded before the real amount was stored', async () => {
    orderMock.mockResolvedValue({
      data: [
        {
          id: 'p-legacy',
          ls_order_number: null,
          package_id: 'small',
          credits_purchased: 100,
          price_cents: 499,
          paid_total_cents: null,
          paid_currency: null,
          refunded_total_cents: 0,
          is_test_mode: false,
          created_at: '2026-01-15T10:00:00Z',
        },
      ],
      error: null,
    });
    const { GET } = await import('@/app/api/admin/users/[id]/purchases/route');

    const body = await (await GET(request(), params('u-1'))).json();

    expect(body.purchases[0].paidTotalCents).toBe(499);
    expect(body.purchases[0].currency).toBe('EUR');
  });

  it('reports a database failure instead of an empty order list', async () => {
    // An empty list reads as "this account never bought anything" — the one
    // conclusion that must not be reached by accident when filing a withdrawal.
    orderMock.mockResolvedValue({ data: null, error: { message: 'connection lost' } });
    const { GET } = await import('@/app/api/admin/users/[id]/purchases/route');

    const response = await GET(request(), params('u-1'));

    expect(response.status).toBe(500);
  });
});
