/**
 * Gallery source-filter tests (R20)
 *
 * Verifies that GET /api/settings/images applies the correct JSONB filters
 * when the `source` query param is provided:
 * - source=upload  → `metadata->image->>source eq upload`
 * - source=generated → OR(eq generated, is null)  (legacy records = generated)
 * - no source     → no JSONB filter applied
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

// Auth mock — authenticated user
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() =>
    Promise.resolve({
      auth: {
        getUser: vi.fn(() =>
          Promise.resolve({ data: { user: { id: 'test-user' } }, error: null })
        ),
      },
    })
  ),
}));

// Chainable query-builder mock — each method returns the same object (so we
// can capture calls across the chain).
type Call = { method: string; args: unknown[] };

function makeQueryBuilder(calls: Call[], terminalResult: unknown) {
  const chain: Record<string, (...args: unknown[]) => unknown> & {
    then?: (cb: (v: unknown) => unknown) => Promise<unknown>;
  } = {};

  const track = (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
      return chain;
    };

  for (const m of ['from', 'select', 'eq', 'in', 'order', 'filter', 'or', 'range']) {
    chain[m] = track(m);
  }

  // Terminal: awaited chain resolves to the terminal payload
  chain.then = (cb) => Promise.resolve(cb(terminalResult));

  return chain;
}

const imageQueryCalls: Call[] = [];
const countQueryCalls: Call[] = [];

// Track whether the next `.from('sys_jobs_export')` is the image-list query,
// the count query, or the book-counts query.
let fromCallIdx = 0;
let imageListPayload: { data: unknown[]; error: null } = { data: [], error: null };

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from: vi.fn((table: string) => {
      fromCallIdx += 1;
      if (table !== 'sys_jobs_export') {
        return makeQueryBuilder([], { data: [], error: null });
      }
      if (fromCallIdx === 1) {
        return makeQueryBuilder(imageQueryCalls, imageListPayload);
      }
      if (fromCallIdx === 2) {
        return makeQueryBuilder(countQueryCalls, { count: 0, error: null });
      }
      // 3rd call = book-counts (not under test)
      return makeQueryBuilder([], { data: [], error: null });
    }),
  })),
}));

// Mock the provider-agnostic URL resolver (fix for gallery thumbnails bug).
// Use vi.hoisted so the mock fn is initialized before vi.mock's factory runs.
const { resolveImageFromMetadataMock } = vi.hoisted(() => ({
  resolveImageFromMetadataMock: vi.fn(),
}));
vi.mock('@/lib/services/exports/signedUrlHelper', () => ({
  resolveImageFromMetadata: resolveImageFromMetadataMock,
}));

import { GET } from '@/app/api/settings/images/route';

function buildRequest(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  return new Request(`http://localhost/api/settings/images?${qs}`);
}

describe('GET /api/settings/images — source filter (R20)', () => {
  beforeEach(() => {
    imageQueryCalls.length = 0;
    countQueryCalls.length = 0;
    fromCallIdx = 0;
    imageListPayload = { data: [], error: null };
    resolveImageFromMetadataMock.mockReset();
  });

  it('applies `source=upload` as JSONB eq filter on both image-list and count queries', async () => {
    await GET(buildRequest({ source: 'upload' }) as any);

    const imgFilter = imageQueryCalls.find((c) => c.method === 'filter');
    expect(imgFilter).toBeDefined();
    expect(imgFilter!.args).toEqual(['metadata->image->>source', 'eq', 'upload']);

    const countFilter = countQueryCalls.find((c) => c.method === 'filter');
    expect(countFilter).toBeDefined();
    expect(countFilter!.args).toEqual(['metadata->image->>source', 'eq', 'upload']);
  });

  it('applies `source=generated` as OR(eq generated, is null) — legacy records treated as generated', async () => {
    await GET(buildRequest({ source: 'generated' }) as any);

    const imgOr = imageQueryCalls.find((c) => c.method === 'or');
    expect(imgOr).toBeDefined();
    expect(imgOr!.args[0]).toBe(
      'metadata->image->>source.eq.generated,metadata->image->>source.is.null'
    );

    const countOr = countQueryCalls.find((c) => c.method === 'or');
    expect(countOr).toBeDefined();
  });

  it('applies no JSONB source filter when `source` is omitted', async () => {
    await GET(buildRequest({}) as any);

    expect(imageQueryCalls.some((c) => c.method === 'filter')).toBe(false);
    expect(imageQueryCalls.some((c) => c.method === 'or')).toBe(false);
    expect(countQueryCalls.some((c) => c.method === 'filter')).toBe(false);
    expect(countQueryCalls.some((c) => c.method === 'or')).toBe(false);
  });

  it('rejects invalid source values with 400', async () => {
    const res = await GET(buildRequest({ source: 'bogus' }) as any);
    expect(res.status).toBe(400);
  });

  // Bug fix: gallery route previously produced empty signedUrl for Supabase-stored
  // images because it skipped the shared resolver and only accepted pre-signed http(s)
  // paths. Must use resolveImageFromMetadata — same path as /api/images/history.
  it('populates signedUrl via resolveImageFromMetadata for Supabase-stored images', async () => {
    imageListPayload = {
      data: [
        {
          id: 'job-1',
          book_id: 'book-1',
          export_type: 'section-image',
          file_url: null,
          created_at: '2026-04-15T00:00:00Z',
          expires_at: '2027-04-15T00:00:00Z',
          metadata: {
            image: { storage_path: 'user-1/book-1/moments/m-1/image.png', source: 'generated' },
            storage: { provider: 'supabase', path: 'user-1/book-1/moments/m-1/image.png' },
          },
          cnt_books: { id: 'book-1', title: 'Test Book' },
        },
      ],
      error: null,
    };

    resolveImageFromMetadataMock.mockResolvedValue({
      url: 'https://supabase.example/signed/abc?token=xyz',
      storagePath: 'user-1/book-1/moments/m-1/image.png',
    });

    const res = await GET(buildRequest({}) as any);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { images: Array<{ signedUrl: string; storagePath: string }> };

    expect(resolveImageFromMetadataMock).toHaveBeenCalledTimes(1);
    expect(body.images).toHaveLength(1);
    expect(body.images[0].signedUrl).toBe('https://supabase.example/signed/abc?token=xyz');
    expect(body.images[0].storagePath).toBe('user-1/book-1/moments/m-1/image.png');
  });

  it('returns empty signedUrl (not a crash) when resolver yields null and no legacy URL exists', async () => {
    imageListPayload = {
      data: [
        {
          id: 'job-2',
          book_id: 'book-1',
          export_type: 'section-image',
          file_url: null,
          created_at: '2026-04-15T00:00:00Z',
          expires_at: '2027-04-15T00:00:00Z',
          metadata: { image: {} },
          cnt_books: { id: 'book-1', title: 'Test Book' },
        },
      ],
      error: null,
    };
    resolveImageFromMetadataMock.mockResolvedValue(null);

    const res = await GET(buildRequest({}) as any);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { images: Array<{ signedUrl: string }> };

    expect(body.images[0].signedUrl).toBe('');
  });

});
