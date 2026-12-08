/**
 * Blog Post Cover Generator (Satori, public)
 *
 * Renders a 1200×630 cover for a published blog post. Design is selected
 * by the post's category (hard mapping in cover-config.ts).
 *
 * Used by:
 *   - BlogPostCard (`<NextImage src>`)
 *   - Blog post detail page (hero `<NextImage src>` + `Metadata.openGraph.images`)
 *
 * Why this lives at /api/cms/blog-cover/* and not as the Next.js
 * `opengraph-image.tsx` file convention next to page.tsx:
 * Next 16 Turbopack does NOT compile `opengraph-image.tsx` files placed
 * inside route groups (`(marketing)/...`). A regular API route with the
 * same payload sidesteps the convention entirely.
 *
 * Caching strategy (4 layers):
 *   A) Browser cache: explicit `Cache-Control: public, max-age=86400, immutable`
 *      — once a browser has the cover, no further bytes flow for 24h.
 *   B) Module-scope font cache: Google Fonts are fetched ONCE per container
 *      lifetime, not per request. ~500–1000ms saved per cache miss.
 *   C) Two-tier cache for DB lookup + rendered PNG:
 *      - DB lookup: `unstable_cache` with tag `blog-cover` (JSON-safe data,
 *        invalidated by admin CMS mutations).
 *      - PNG bytes: in-memory module-scope LRU map keyed by `${id}:${updatedAt}`.
 *        Self-invalidating — a title change advances `updatedAt`, producing
 *        a new key and evicting the stale entry via FIFO. `unstable_cache`
 *        cannot hold `Uint8Array` (JSON-serialized to `{}`, breaks the body).
 *      - Inflight deduplication: parallel requests for the same key share a
 *        single in-progress render Promise (cold-container + listing page
 *        would otherwise render N copies in parallel).
 *   D) Pre-render at build time via `generateStaticParams` for every
 *      published post. New posts published after build still render
 *      on-demand (dynamicParams = true is the default).
 */

import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import { unstable_cache } from 'next/cache';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { getAdminClient } from '@/lib/supabase/admin';
import {
  resolveCategoryFromUrlSlug,
  getBlogCategoryView,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';
import { renderCoverDesign, COVER_SIZE } from '@/lib/blog/cover-designs';
import type { BlogLocale } from '@/lib/types/cms-blog.types';
import { logger } from '@/lib/logging';

export const runtime = 'nodejs';

// Note: no `export const revalidate` here. In a Route Handler with dynamic
// params + admin-client DB calls, that flag has no effect — the route is
// classified as dynamic. Cache lifetime is enforced by the layers below
// (unstable_cache `revalidate`, browser `Cache-Control`, module-scope map).

const ONE_DAY_SECONDS = 86400;
const COVER_TAG = 'blog-cover';

// ---------------------------------------------------------------------------
// Layer B: module-scope font cache
// ---------------------------------------------------------------------------

interface FontBundle {
  loraRegular: ArrayBuffer;
  loraItalic: ArrayBuffer;
  interMedium: ArrayBuffer;
  interBold: ArrayBuffer;
}

let fontPromise: Promise<FontBundle> | null = null;

async function loadGoogleFont(family: string, weight: number, italic = false): Promise<ArrayBuffer> {
  const ital = italic ? 'ital,wght@1,' : 'wght@';
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:${ital}${weight}&display=swap`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible)' } },
  ).then((r) => r.text());

  const match = css.match(/src: url\(([^)]+)\)/);
  if (!match?.[1]) throw new Error(`Font not found: ${family} ${weight}${italic ? ' italic' : ''}`);
  return fetch(match[1]).then((r) => r.arrayBuffer());
}

function loadFontsCached(): Promise<FontBundle> {
  if (!fontPromise) {
    fontPromise = Promise.all([
      loadGoogleFont('Lora', 500),
      loadGoogleFont('Lora', 500, true),
      loadGoogleFont('Inter', 500),
      loadGoogleFont('Inter', 700),
    ]).then(([loraRegular, loraItalic, interMedium, interBold]) => ({
      loraRegular,
      loraItalic,
      interMedium,
      interBold,
    }));
    // Reset on failure so the next request retries the fetch.
    fontPromise.catch(() => {
      fontPromise = null;
    });
  }
  return fontPromise;
}

// ---------------------------------------------------------------------------
// Layer C: unstable_cache for DB lookup + PNG render
// ---------------------------------------------------------------------------

const loadPostForCover = unstable_cache(
  async (slug: string, locale: BlogLocale) => {
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    return repo.loadBySlug(slug, locale);
  },
  ['blog-cover-post-lookup-v1'],
  { revalidate: ONE_DAY_SECONDS, tags: [COVER_TAG] },
);

// In-memory LRU-ish PNG cache. Map preserves insertion order, so deleting
// the first key on overflow gives FIFO eviction — close enough to LRU for
// our access pattern (every Card on /blog hits within seconds of each other).
const PNG_CACHE_LIMIT = 100;
const pngCache = new Map<string, Uint8Array>();

// Inflight deduplication: when a cold container starts and a /blog page
// loads with N cards, all N requests hit the same cache miss and would
// otherwise render N times in parallel. We share the in-progress Promise
// per cache key so only the first request renders, the rest await it.
const inflight = new Map<string, Promise<Uint8Array>>();

async function generatePng(
  title: string,
  category: BlogCategorySlug,
  locale: BlogLocale,
  readingTimeMinutes: number | null,
): Promise<Uint8Array> {
  const fonts = await loadFontsCached();
  const element = renderCoverDesign({ title, category, locale, readingTimeMinutes });
  const response = new ImageResponse(element, {
    ...COVER_SIZE,
    fonts: [
      { name: 'Lora', data: fonts.loraRegular, weight: 500, style: 'normal' },
      { name: 'Lora', data: fonts.loraItalic, weight: 500, style: 'italic' },
      { name: 'Inter', data: fonts.interMedium, weight: 500, style: 'normal' },
      { name: 'Inter', data: fonts.interBold, weight: 700, style: 'normal' },
    ],
  });
  return new Uint8Array(await response.arrayBuffer());
}

function storeInPngCache(cacheKey: string, bytes: Uint8Array): void {
  if (pngCache.size >= PNG_CACHE_LIMIT) {
    const firstKey = pngCache.keys().next().value;
    if (firstKey !== undefined) pngCache.delete(firstKey);
  }
  pngCache.set(cacheKey, bytes);
}

async function renderCoverPng(
  cacheKey: string,
  title: string,
  category: BlogCategorySlug,
  locale: BlogLocale,
  readingTimeMinutes: number | null,
): Promise<Uint8Array> {
  const cached = pngCache.get(cacheKey);
  if (cached) return cached;

  const pending = inflight.get(cacheKey);
  if (pending) return pending;

  const promise = generatePng(title, category, locale, readingTimeMinutes)
    .then((bytes) => {
      storeInPngCache(cacheKey, bytes);
      return bytes;
    })
    .finally(() => {
      inflight.delete(cacheKey);
    });

  inflight.set(cacheKey, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Layer D: pre-render at build time
// ---------------------------------------------------------------------------

export async function generateStaticParams(): Promise<{ category: string; slug: string }[]> {
  try {
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    const slugs = await repo.loadPublishedSlugs();
    const params: { category: string; slug: string }[] = [];
    const seen = new Set<string>();
    for (const s of slugs) {
      const view = getBlogCategoryView(s.category, s.locale);
      const key = `${view.slug}/${s.slug}`;
      if (!seen.has(key)) {
        seen.add(key);
        params.push({ category: view.slug, slug: s.slug });
      }
    }
    return params;
  } catch (error) {
    logger.error('[Blog Cover] generateStaticParams failed — covers will render on-demand', {
      context: 'api/cms/blog-cover.generateStaticParams',
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

interface Params {
  params: Promise<{ category: string; slug: string }>;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { category: urlCategorySlug, slug } = await params;

  const resolved = resolveCategoryFromUrlSlug(urlCategorySlug);
  if (!resolved) {
    return new Response('Not found', { status: 404 });
  }

  const post = await loadPostForCover(slug, resolved.locale);
  if (!post || post.category !== resolved.category.id) {
    return new Response('Not found', { status: 404 });
  }

  // Cache key includes updatedAt so a title-change naturally produces a fresh
  // entry even before tag-invalidation propagates. Falls back to id alone
  // if updatedAt is missing.
  const cacheKey = `${post.id}:${post.updatedAt ?? ''}`;

  const bytes = await renderCoverPng(
    cacheKey,
    post.title,
    post.category as BlogCategorySlug,
    post.locale,
    post.readingTimeMinutes,
  );

  // `Uint8Array<ArrayBufferLike>` is structurally `BufferSource` and a valid
  // `BodyInit`, but the lib.dom.d.ts generic narrowing in TS 5.x rejects it
  // without an explicit assertion. Runtime is unaffected.
  return new Response(bytes as BodyInit, {
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': `public, max-age=${ONE_DAY_SECONDS}, s-maxage=${ONE_DAY_SECONDS}, immutable`,
    },
  });
}
