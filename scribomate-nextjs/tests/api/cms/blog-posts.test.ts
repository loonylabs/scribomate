/**
 * Public Blog Posts API Tests
 *
 * Covers GET /api/cms/blog/posts (list, locale-filtered, cached).
 *
 * @since Blog CMS
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getAdminClient } from '@/lib/supabase/admin';
import { GET as listPosts } from '@/app/api/cms/blog/posts/route';
import { NextRequest } from 'next/server';

function createChainableMock(finalResult: { data: unknown; error: unknown }) {
  const chainable: Record<string, unknown> = {};
  const methods = ['select', 'eq', 'order', 'limit', 'maybeSingle'];
  methods.forEach((m) => {
    (chainable as Record<string, () => unknown>)[m] = vi.fn().mockReturnValue(chainable);
  });
  chainable.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(finalResult).then(resolve);
  return chainable;
}

function makeMockClient(result: { data: unknown; error: unknown }) {
  return { from: vi.fn().mockReturnValue(createChainableMock(result)) };
}

const POST_ROW = {
  id: 'p-1',
  translation_group_id: 'g-1',
  locale: 'de',
  slug: 'kinderbuch',
  category: 'selbst-schreiben',
  title: 'Kinderbuch',
  excerpt: 'Test',
  tags: ['k'],
  reading_time_minutes: 1,
  seo_title: null,
  seo_description: null,
  seo_keywords: null,
  is_published: true,
  show_cta: true,
  published_at: '2026-04-01T08:00:00Z',
  created_at: '2026-04-01T08:00:00Z',
  updated_at: '2026-04-01T08:00:00Z',
};

describe('Public Blog Posts API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists published posts (default locale=de)', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      makeMockClient({ data: [POST_ROW], error: null }) as never,
    );
    const req = new NextRequest('http://localhost/api/cms/blog/posts');
    const res = await listPosts(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.posts).toHaveLength(1);
    expect(json.data.posts[0].slug).toBe('kinderbuch');
  });

  it('respects locale=en', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      makeMockClient({ data: [], error: null }) as never,
    );
    const req = new NextRequest('http://localhost/api/cms/blog/posts?locale=en');
    const res = await listPosts(req);
    expect(res.status).toBe(200);
  });

  it('respects limit param', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      makeMockClient({ data: [], error: null }) as never,
    );
    const req = new NextRequest('http://localhost/api/cms/blog/posts?limit=5');
    const res = await listPosts(req);
    expect(res.status).toBe(200);
  });

  it('rejects invalid locale', async () => {
    const req = new NextRequest('http://localhost/api/cms/blog/posts?locale=fr');
    const res = await listPosts(req);
    expect(res.status).toBe(400);
  });

  it('rejects negative limit', async () => {
    const req = new NextRequest('http://localhost/api/cms/blog/posts?limit=-1');
    const res = await listPosts(req);
    expect(res.status).toBe(400);
  });

  it('caches via Cache-Control header', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      makeMockClient({ data: [], error: null }) as never,
    );
    const req = new NextRequest('http://localhost/api/cms/blog/posts');
    const res = await listPosts(req);
    expect(res.headers.get('cache-control')).toContain('s-maxage=300');
  });

  it('returns 500 on db error', async () => {
    vi.mocked(getAdminClient).mockReturnValue(
      makeMockClient({ data: null, error: { message: 'down' } }) as never,
    );
    const req = new NextRequest('http://localhost/api/cms/blog/posts');
    const res = await listPosts(req);
    expect(res.status).toBe(500);
  });
});
