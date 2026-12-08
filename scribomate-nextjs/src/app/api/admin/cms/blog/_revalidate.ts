/**
 * Shared on-demand revalidation for blog CMS mutations.
 *
 * The public blog routes (`/blog`, `/blog/[category]`,
 * `/blog/[category]/[slug]`) are ISR-cached with `revalidate = 300`.
 * Without an explicit revalidation trigger, admin publish/update/delete
 * actions become visible only after the cache window expires.
 *
 * Always-revalidate strategy: covers create/update/delete/unpublish and
 * slug- or category-changes without diff-tracking. Admin mutations are
 * infrequent enough that a full blog-tree invalidation is negligible.
 */

import { revalidatePath, revalidateTag } from 'next/cache';
import { logger } from '@/lib/logging';

const PATHS_TO_REVALIDATE: ReadonlyArray<readonly [string, 'page' | undefined]> = [
  ['/blog', undefined],
  ['/blog/[category]', 'page'],
  ['/blog/[category]/[slug]', 'page'],
  ['/sitemap.xml', undefined],
];

// Cover generator (`/api/cms/blog-cover/...`) caches DB lookup + rendered PNG
// in `unstable_cache` under this tag. Title or category changes must
// invalidate it; otherwise the static cover would lag behind the post.
const COVER_CACHE_TAG = 'blog-cover';

export function revalidateBlogPaths(): void {
  for (const [path, mode] of PATHS_TO_REVALIDATE) {
    try {
      if (mode) {
        revalidatePath(path, mode);
      } else {
        revalidatePath(path);
      }
    } catch (error) {
      logger.warn('[Blog] revalidatePath failed', {
        context: 'revalidateBlogPaths',
        error: error instanceof Error ? error.message : String(error),
        metadata: { path, mode },
      });
    }
  }

  try {
    // Next.js 16 requires a second `profile` arg controlling the lifetime of
    // the next cache-fill after invalidation. 'default' matches the existing
    // `unstable_cache({ revalidate: 86400 })` setting on the cover route.
    revalidateTag(COVER_CACHE_TAG, 'default');
  } catch (error) {
    logger.warn('[Blog] revalidateTag failed', {
      context: 'revalidateBlogPaths',
      error: error instanceof Error ? error.message : String(error),
      metadata: { tag: COVER_CACHE_TAG },
    });
  }
}
