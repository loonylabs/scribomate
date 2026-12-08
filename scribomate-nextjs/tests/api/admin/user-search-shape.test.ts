/**
 * The response shape of the admin user search.
 *
 * This endpoint answers through `paginatedResponse` — `{ success, data, meta }`
 * — while its sibling referral routes answer with a named key (`{ partners }`,
 * `{ commissions }`). `apiClient` hands back the raw body and unwraps nothing,
 * so a caller reading `.users` gets `undefined` and shows an empty list. That
 * is exactly what happened on the partner screen: the search silently returned
 * nothing and no partner could be added.
 *
 * An empty result is indistinguishable from a broken one at the call site, so
 * the shape is pinned here rather than left to whoever writes the next caller.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const requireAdminMock = vi.fn();
const rangeMock = vi.fn();
const countMock = vi.fn();

vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: requireAdminMock,
  getUserRole: vi.fn(),
}));

// The count query is awaited as a builder (`await countQuery`), the data query
// resolves through `.range(...)`. A thenable chain covers both without caring
// which order the route calls them in.
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from: vi.fn((table: string) => {
      if (table === 'bill_partner_accounts') {
        return { select: vi.fn().mockResolvedValue({ data: [] }) };
      }
      const chain: Record<string, unknown> = {
        select: vi.fn((_cols: string, opts?: { head?: boolean }) => {
          chain.__head = opts?.head === true;
          return chain;
        }),
        or: vi.fn(() => chain),
        not: vi.fn(() => chain),
        order: vi.fn(() => chain),
        range: vi.fn(() => rangeMock()),
        then: (resolve: (v: unknown) => void) =>
          resolve(chain.__head ? countMock() : rangeMock()),
      };
      return chain;
    }),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const HIT = {
  id: 'u-1',
  email: 'buyer@example.com',
  display_name: 'Buyer',
  created_at: '2026-01-01T00:00:00Z',
};

const search = (q: string) =>
  new NextRequest(`http://localhost/api/admin/users/search?q=${encodeURIComponent(q)}`);

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue(null);
  countMock.mockResolvedValue({ count: 1, error: null });
  rangeMock.mockResolvedValue({ data: [HIT], error: null });
});

describe('GET /api/admin/users/search — response shape', () => {
  it('returns hits under `data`, and has no `users` key for a caller to reach for', async () => {
    const { GET } = await import('@/app/api/admin/users/search/route');

    const body = await (await GET(search('buyer'))).json();

    expect(body.data).toHaveLength(1);
    expect(body.data[0].email).toBe('buyer@example.com');
    expect(body).not.toHaveProperty('users');
  });

  it('keeps the same shape when a query is too short to run', async () => {
    // The early return builds its own response — a different shape here would
    // break every caller on the first keystroke rather than on the second.
    const { GET } = await import('@/app/api/admin/users/search/route');

    const body = await (await GET(search('b'))).json();

    expect(body.data).toEqual([]);
    expect(body).not.toHaveProperty('users');
  });
});
