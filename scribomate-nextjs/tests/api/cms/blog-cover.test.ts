/**
 * Blog Cover Generator API Tests
 *
 * Covers GET /api/cms/blog-cover/[category]/[slug] — Satori-rendered
 * 1200×630 PNG cover for a published blog post.
 *
 * Verifies:
 *   - 200 with PNG body + correct Cache-Control / Content-Type headers
 *     when the post exists and matches the URL category
 *   - 404 for unknown URL category, missing post, or category mismatch
 *
 * Each test uses a unique post-id so the module-scope PNG cache cannot
 * leak between tests. Font fetches and the actual Satori render are
 * stubbed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next/og', () => ({
  ImageResponse: class {
    constructor(_el: unknown, _opts: unknown) {}
    arrayBuffer() {
      // PNG magic bytes — enough to satisfy "is a PNG" sniffing.
      return Promise.resolve(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer,
      );
    }
  },
}));

vi.mock('next/cache', () => ({
  unstable_cache: <Args extends unknown[], R>(fn: (...args: Args) => R) => fn,
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { mockLoadBySlug, mockLoadPublishedSlugs } = vi.hoisted(() => ({
  mockLoadBySlug: vi.fn(),
  mockLoadPublishedSlugs: vi.fn(),
}));
vi.mock('@/repositories/cms-blog.repository', () => ({
  CmsBlogRepository: class {
    loadBySlug = mockLoadBySlug;
    loadPublishedSlugs = mockLoadPublishedSlugs;
  },
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn().mockReturnValue({}),
}));

import { GET } from '@/app/api/cms/blog-cover/[category]/[slug]/route';
import { NextRequest } from 'next/server';

function ctx(category: string, slug: string) {
  return { params: Promise.resolve({ category, slug }) };
}

function postFixture(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: `id-${Math.random().toString(36).slice(2, 10)}`,
    slug: 'a-post',
    locale: 'de',
    category: 'selbst-schreiben',
    title: 'A Post',
    readingTimeMinutes: 4,
    updatedAt: '2026-05-07T10:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Stub Google Font fetches. Real network would slow tests + flake on CI.
  global.fetch = vi.fn().mockImplementation((url: string) => {
    if (typeof url === 'string' && url.includes('fonts.googleapis.com')) {
      return Promise.resolve({
        text: () =>
          Promise.resolve('src: url(https://fonts.gstatic.com/s/font.woff2) format("woff2");'),
      });
    }
    if (typeof url === 'string' && url.includes('fonts.gstatic.com')) {
      return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    }
    return Promise.reject(new Error(`Unexpected fetch: ${url}`));
  }) as never;
});

describe('GET /api/cms/blog-cover/[category]/[slug]', () => {
  it('returns 200 with PNG body and correct cache headers for a valid post', async () => {
    mockLoadBySlug.mockResolvedValueOnce(
      postFixture({ slug: 'happy-path', category: 'selbst-schreiben', locale: 'de' }),
    );

    const res = await GET(
      new NextRequest('http://localhost/api/cms/blog-cover/selbst-schreiben/happy-path'),
      ctx('selbst-schreiben', 'happy-path'),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=86400, s-maxage=86400, immutable',
    );
    const body = await res.arrayBuffer();
    expect(body.byteLength).toBeGreaterThan(0);
    // PNG magic
    expect(new Uint8Array(body)[0]).toBe(0x89);
  });

  it('returns 404 for an unknown URL category slug', async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/cms/blog-cover/not-a-real-category/foo'),
      ctx('not-a-real-category', 'foo'),
    );
    expect(res.status).toBe(404);
    expect(mockLoadBySlug).not.toHaveBeenCalled();
  });

  it('returns 404 when the post does not exist', async () => {
    mockLoadBySlug.mockResolvedValueOnce(null);

    const res = await GET(
      new NextRequest('http://localhost/api/cms/blog-cover/selbst-schreiben/missing'),
      ctx('selbst-schreiben', 'missing'),
    );
    expect(res.status).toBe(404);
  });

  it('returns 404 when post category does not match URL category', async () => {
    mockLoadBySlug.mockResolvedValueOnce(
      postFixture({
        slug: 'wrong-cat',
        category: 'magie-des-erzaehlens', // post belongs to another category
        locale: 'de',
      }),
    );

    const res = await GET(
      new NextRequest('http://localhost/api/cms/blog-cover/selbst-schreiben/wrong-cat'),
      ctx('selbst-schreiben', 'wrong-cat'),
    );
    expect(res.status).toBe(404);
  });

  it('resolves locale from English category slug', async () => {
    mockLoadBySlug.mockResolvedValueOnce(
      postFixture({ slug: 'english-post', category: 'selbst-schreiben', locale: 'en' }),
    );

    const res = await GET(
      new NextRequest('http://localhost/api/cms/blog-cover/write-your-own/english-post'),
      ctx('write-your-own', 'english-post'),
    );

    expect(res.status).toBe(200);
    // Repository was queried with the resolved English locale
    expect(mockLoadBySlug).toHaveBeenCalledWith('english-post', 'en');
  });
});
