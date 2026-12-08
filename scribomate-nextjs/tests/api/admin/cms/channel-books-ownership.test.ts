/**
 * Publishing a book to a public channel — whose books may go there.
 *
 * A row in `cms_channel_books` is what makes a book publicly readable: the RLS
 * policies on `cnt_books` grant SELECT to `anon` for exactly those books, and
 * `is_featured` puts one on the landing page. That is advertising for Scribomate.
 *
 * The rule: only books owned by an operator account may be published there.
 *
 * Without this guard the admin route accepted any `bookId`, so one mis-click
 * in /admin/cms would have broken that promise. When the guard was added, all
 * existing rows were operator-owned, so nothing was broken — the exposure was
 * that nothing prevented it.
 *
 * The check is on the *owner's role*, not on "is the caller the owner": moderators
 * may curate, but only content that belongs to an operator account. Consent from
 * users would be the other way to open this, and is deliberately not built yet —
 * the hard part is withdrawal, not collection.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth/requireAdmin', () => ({ requireAdmin: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { POST } from '@/app/api/admin/cms/channels/[id]/books/route';
import { NextRequest } from 'next/server';

/** Chainable Supabase stub that resolves to a per-table fixture. */
function client(tables: Record<string, { data: unknown; error: unknown }>) {
  const from = vi.fn((table: string) => {
    const result = tables[table] ?? { data: null, error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'neq', 'order', 'limit', 'single', 'insert', 'update', 'delete', 'in', 'maybeSingle']) {
      chain[m] = vi.fn().mockReturnValue(chain);
    }
    (chain as { then: unknown }).then = (res: (v: unknown) => unknown, rej?: (r: unknown) => unknown) =>
      Promise.resolve(result).then(res, rej);
    return chain;
  });
  return { from } as unknown as ReturnType<typeof getAdminClient>;
}

const CHANNEL = { id: 'ch-1', slug: 'kids', name: 'Kids', is_active: true };

// The schema requires real UUIDs, so the fixtures cannot use readable ids:
// 1111… user-owned · 2222… operator-owned · 3333… orphaned · 4444… missing.

function post(bookId: string) {
  return POST(
    new NextRequest('http://localhost/api/admin/cms/channels/ch-1/books', {
      method: 'POST',
      body: JSON.stringify({ bookId, locale: 'de' }),
    }),
    { params: Promise.resolve({ id: 'ch-1' }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(null);
});

describe('publishing to a public channel', () => {
  it('refuses a book owned by a normal user', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      client({
        cms_channels: { data: CHANNEL, error: null },
        cnt_books: { data: { id: '11111111-1111-4111-8111-111111111111', user_id: 'user-1' }, error: null },
        user_profiles: { data: { role: 'user' }, error: null },
        // Insert would succeed — so a red test means the guard is missing,
        // not that the mock fell over further down.
        cms_channel_books: { data: { id: 'cb-new' }, error: null },
      }),
    );

    const response = await post('11111111-1111-4111-8111-111111111111');

    expect(response.status).toBe(403);
    const body = await response.json();
    // The message has to say why, or the next operator will assume a bug.
    expect(JSON.stringify(body)).toMatch(/Betreiber-Kontos/);
  });

  it('allows a book owned by an operator account', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      client({
        cms_channels: { data: CHANNEL, error: null },
        cnt_books: { data: { id: '22222222-2222-4222-8222-222222222222', user_id: 'admin-1' }, error: null },
        user_profiles: { data: { role: 'admin' }, error: null },
        cms_channel_books: { data: { id: 'cb-new', book_id: '22222222-2222-4222-8222-222222222222' }, error: null },
      }),
    );

    const response = await post('22222222-2222-4222-8222-222222222222');

    expect(response.status).toBeLessThan(400);
  });

  it('refuses a book that has already lost its owner', async () => {
    // user_id = NULL after account deletion. Nobody can consent any more, so it
    // must not become advertising either.
    vi.mocked(getAdminClient).mockReturnValue(
      client({
        cms_channels: { data: CHANNEL, error: null },
        cnt_books: { data: { id: '33333333-3333-4333-8333-333333333333', user_id: null }, error: null },
        // Insert would succeed — so a red test means the guard is missing,
        // not that the mock fell over further down.
        cms_channel_books: { data: { id: 'cb-new' }, error: null },
      }),
    );

    const response = await post('33333333-3333-4333-8333-333333333333');

    expect(response.status).toBe(403);
  });

  it('refuses a book that does not exist', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      client({
        cms_channels: { data: CHANNEL, error: null },
        cnt_books: { data: null, error: null },
        // Insert would succeed — so a red test means the guard is missing,
        // not that the mock fell over further down.
        cms_channel_books: { data: { id: 'cb-new' }, error: null },
      }),
    );

    const response = await post('44444444-4444-4444-8444-444444444444');

    expect(response.status).toBe(404);
  });
});
