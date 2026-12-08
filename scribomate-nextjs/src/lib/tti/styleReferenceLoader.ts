/**
 * Style Reference Image Loader
 *
 * Loads style reference images from the private Supabase bucket
 * via signed URLs and converts them to base64 for use with TTI middleware.
 *
 * Used by both section-image and character-image API routes.
 */

import { createClient } from '@supabase/supabase-js';
import { getStyleReferenceById } from '@/lib/config/illustration';
import { logger } from '@/lib/logging';

interface StyleCacheEntry { base64: string; mimeType: string; timestamp: number; }

/**
 * In-memory LRU cache for style reference images (per-process).
 *
 * Style refs are static, public-equivalent assets (RLS allows all authenticated
 * users to read them) — the cache key is the bare styleReferenceId, shared across
 * users. No user-scope needed.
 *
 * @internal Exported for testing only.
 */
export const STYLE_REF_CACHE = new Map<string, StyleCacheEntry>();
const STYLE_REF_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes
const STYLE_REF_CACHE_MAX_SIZE = 50;

function styleCacheGet(key: string): StyleCacheEntry | null {
  const entry = STYLE_REF_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp >= STYLE_REF_CACHE_TTL_MS) {
    STYLE_REF_CACHE.delete(key);
    return null;
  }
  STYLE_REF_CACHE.delete(key);
  entry.timestamp = Date.now();
  STYLE_REF_CACHE.set(key, entry);
  return entry;
}

function styleCacheSet(key: string, base64: string, mimeType: string): void {
  if (!STYLE_REF_CACHE.has(key) && STYLE_REF_CACHE.size >= STYLE_REF_CACHE_MAX_SIZE) {
    const oldestKey = STYLE_REF_CACHE.keys().next().value;
    if (oldestKey !== undefined) STYLE_REF_CACHE.delete(oldestKey);
  } else if (STYLE_REF_CACHE.has(key)) {
    STYLE_REF_CACHE.delete(key);
  }
  STYLE_REF_CACHE.set(key, { base64, mimeType, timestamp: Date.now() });
}

/** Current entry count — for the debug-memory endpoint. Never exposes contents. */
export function getStyleRefCacheSize(): number {
  return STYLE_REF_CACHE.size;
}

/**
 * Load a style reference image by its ID.
 * Uses service role key to generate a signed URL, then fetches the image.
 * Returns base64 data and mime type, or null if not found/failed.
 */
export async function loadStyleReferenceImage(
  styleReferenceId: string
): Promise<{ base64: string; mimeType: string } | null> {
  const styleRef = getStyleReferenceById(styleReferenceId);
  if (!styleRef) {
    logger.warn('[styleReferenceLoader] Style reference not found', {
      context: 'loadStyleReferenceImage',
      metadata: { styleReferenceId },
    });
    return null;
  }

  const cached = styleCacheGet(styleReferenceId);
  if (cached) {
    logger.debug('[styleReferenceLoader] Cache hit', {
      context: 'loadStyleReferenceImage',
      metadata: { styleReferenceId },
    });
    return { base64: cached.base64, mimeType: cached.mimeType };
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );

    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from('illustration-style-references')
      .createSignedUrl(styleRef.filename, 300); // 5 minutes — only needed for this fetch

    if (signedUrlError || !signedUrlData?.signedUrl) {
      logger.error('[styleReferenceLoader] Failed to create signed URL', {
        context: 'loadStyleReferenceImage',
        metadata: { styleReferenceId, error: signedUrlError?.message },
      });
      return null;
    }

    const response = await fetch(signedUrlData.signedUrl);
    if (!response.ok) {
      logger.error('[styleReferenceLoader] Failed to fetch style reference image', {
        context: 'loadStyleReferenceImage',
        metadata: { styleReferenceId, status: response.status },
      });
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');

    const contentType = response.headers.get('content-type') || 'image/png';
    const mimeType = contentType.startsWith('image/') ? contentType : 'image/png';

    styleCacheSet(styleReferenceId, base64, mimeType);

    logger.debug('[styleReferenceLoader] Loaded style reference image', {
      context: 'loadStyleReferenceImage',
      metadata: { styleReferenceId, sizeBytes: arrayBuffer.byteLength },
    });

    return { base64, mimeType };
  } catch (error) {
    logger.error('[styleReferenceLoader] Error loading style reference image', {
      context: 'loadStyleReferenceImage',
      metadata: {
        styleReferenceId,
        error: error instanceof Error ? error.message : 'Unknown',
      },
    });
    return null;
  }
}

/**
 * Load multiple style reference images by their IDs.
 * Returns only successfully loaded images (filters out failures).
 */
export async function loadStyleReferenceImages(
  styleReferenceIds: string[]
): Promise<Array<{ base64: string; mimeType: string }>> {
  const results = await Promise.all(
    styleReferenceIds.map((id) => loadStyleReferenceImage(id))
  );
  return results.filter((r): r is { base64: string; mimeType: string } => r !== null);
}
