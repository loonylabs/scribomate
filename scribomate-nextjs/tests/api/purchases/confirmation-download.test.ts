/**
 * Downloading your own order confirmation.
 *
 * This is the fallback for a confirmation email that never arrived, so it has
 * to be reachable — and reachable only by the person who bought. It is a
 * service-role read, which means ownership is filtered explicitly rather than
 * left to RLS; the id alone must never be enough to pull someone else's
 * receipt, which carries their address and what they paid.
 *
 * It is served as an attachment on purpose: a page in an account is not a
 * durable medium, a saved file is closer to one.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const getUserMock = vi.fn();
const maybeSingleMock = vi.fn();
const eqSpy = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: getUserMock } }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: string) => {
        eqSpy(col, val);
        return chain;
      },
      maybeSingle: maybeSingleMock,
    };
    return { from: () => chain };
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const PURCHASE = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  package_id: 'starter',
  credits_purchased: 500,
  price_cents: 999,
  paid_total_cents: 999,
  paid_tax_cents: 159,
  paid_currency: 'EUR',
  ls_order_number: 1234528,
  withdrawal_consent_text: 'Ich verlange ausdrücklich die sofortige Ausführung …',
  created_at: '2026-07-30T10:00:00Z',
};

const request = () => new NextRequest('http://localhost/api/purchases/x/confirmation');
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  maybeSingleMock.mockResolvedValue({ data: PURCHASE, error: null });
});

describe('GET /api/purchases/[id]/confirmation', () => {
  it('refuses an anonymous request', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    const { GET } = await import('@/app/api/purchases/[id]/confirmation/route');

    const response = await GET(request(), params(PURCHASE.id));

    expect(response.status).toBe(401);
    expect(maybeSingleMock).not.toHaveBeenCalled();
  });

  it('scopes the lookup to the caller, so another account cannot be read', async () => {
    const { GET } = await import('@/app/api/purchases/[id]/confirmation/route');

    await GET(request(), params(PURCHASE.id));

    expect(eqSpy).toHaveBeenCalledWith('user_id', 'user-1');
    expect(eqSpy).toHaveBeenCalledWith('id', PURCHASE.id);
  });

  it('returns 404 when the purchase is not the caller’s', async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });
    const { GET } = await import('@/app/api/purchases/[id]/confirmation/route');

    const response = await GET(request(), params(PURCHASE.id));

    expect(response.status).toBe(404);
  });

  it('serves the confirmation as a file, never from a shared cache', async () => {
    const { GET } = await import('@/app/api/purchases/[id]/confirmation/route');

    const response = await GET(request(), params(PURCHASE.id));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('attachment');
    expect(response.headers.get('content-disposition')).toContain('1234528');
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('carries the withdrawal instruction and the stored consent wording', async () => {
    // The whole point of the download: the customer gets the document the
    // email was supposed to deliver, with the text they actually accepted.
    const { GET } = await import('@/app/api/purchases/[id]/confirmation/route');

    const body = await (await GET(request(), params(PURCHASE.id))).text();

    expect(body).toContain('Widerrufsbelehrung');
    expect(body).toContain('Ich verlange ausdrücklich die sofortige Ausführung');
    expect(body).toContain('9,99');
  });
});
