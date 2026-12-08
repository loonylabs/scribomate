/**
 * Mira Cards — Image URL helpers (server-only, signed URLs)
 *
 * The `mira-cards-images` bucket is **private** (see migration
 * 20260526120000_mira_cards_foundation.sql) — direct getPublicUrl() will not
 * work for image rendering. Use these helpers from server routes to mint
 * short-lived signed URLs that the browser <img> tag can fetch without an
 * auth header.
 *
 * Bucket layout follows each entity's `image_path` field verbatim:
 *   cards/<card-stem>.webp     — `image_path` from cards.json
 *                                (stems include persona suffixes for
 *                                hero/object archetypes, e.g.
 *                                `hero-unicorn-senna`, `object-spectacles-klar`)
 *   pitches/<pitch-stem>.webp  — `image_path` from pitches.json
 *
 * TTL: 24 hours. These are static brand assets — long TTL is fine, the only
 * cost of a leaked URL is bandwidth (no PII, no per-user content).
 */

import { getAdminClient } from '@/lib/supabase/admin';

const BUCKET = 'mira-cards-images';
const TTL_SECONDS = 60 * 60 * 24; // 24h

/**
 * Sign a single image URL by its full bucket path (e.g. "cards/hero-unicorn-senna.webp").
 * Returns `null` if Supabase Storage returns an error (e.g. the file is
 * missing) — caller decides whether to surface a fallback or skip the entry.
 *
 * Pass the entity's `image_path` field from cards.json directly.
 */
export async function signMiraCardImagePath(bucketPath: string): Promise<string | null> {
  const supabase = getAdminClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(bucketPath, TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/**
 * Batch-sign N image URLs in parallel by their full bucket paths.
 * Returns same-length array; entries are `null` for any path the storage
 * backend rejected.
 */
export async function signMiraCardImagePaths(
  bucketPaths: string[],
): Promise<(string | null)[]> {
  return Promise.all(bucketPaths.map((p) => signMiraCardImagePath(p)));
}
