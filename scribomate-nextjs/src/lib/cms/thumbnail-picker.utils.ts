/**
 * Helpers for the Channel Cover Picker (Story ch02).
 *
 * Thumbnails are stored in `cnt_books.book_data.book.thumbnails[]`.
 * The admin Picker routes need a stable identifier per entry so the
 * client can echo the user's choice back to the server without needing
 * to serialise the full thumbnail object.
 */

import type { StorageReference } from '@/lib/storage/types';

/** Minimal shape used by both routes — full type lives in series.types.ts. */
export interface ThumbnailEntry {
  imageUrl: string;
  storageRef?: StorageReference;
  prompt?: string;
  aspectRatio: '16:9' | '1:1' | '9:16' | '3:4';
  titleText?: string;
  subtitleText?: string;
  generatedAt: string;
  presetId?: string;
}

/**
 * Stable ID for a thumbnail.
 *
 * Derived from the `storageRef` identifier (Google Drive fileId or Supabase
 * bucket+path) so the ID continues to map to the same physical asset even
 * when the owner regenerates thumbnails and the array gets reordered or
 * extended between list and copy calls. The array `index` is appended only
 * as a tiebreaker for the rare case of duplicate refs.
 *
 * For entries without a storageRef we fall back to a `noref:` namespace —
 * those are rendered disabled in the picker anyway.
 */
export function buildThumbnailId(thumb: ThumbnailEntry, index: number): string {
  const ref = thumb.storageRef;
  if (!ref) return `noref:${index}`;
  const key =
    ref.provider === 'google_drive'
      ? `gd:${ref.fileId}`
      : `sb:${ref.bucket}:${ref.path}`;
  return `${fnv1a(key)}:${index}`;
}

/**
 * Given the full thumbnails array + an ID built by {@link buildThumbnailId},
 * return the referenced entry (or null if it does not match).
 */
export function findThumbnailById(
  thumbnails: ThumbnailEntry[],
  id: string,
): { entry: ThumbnailEntry; index: number } | null {
  for (let i = 0; i < thumbnails.length; i++) {
    if (buildThumbnailId(thumbnails[i], i) === id) {
      return { entry: thumbnails[i], index: i };
    }
  }
  return null;
}

/**
 * Sync, pure-JS, non-cryptographic 32-bit FNV-1a hash.
 * Sufficient for stable identity — we don't rely on it for security.
 * Kept inline to avoid pulling `node:crypto` into a file that might be
 * re-exported in a client bundle later.
 */
function fnv1a(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Accessibility heuristic for the list route — safe because it does no IO. */
export function isThumbnailAccessibleShape(ref: StorageReference | undefined): boolean {
  if (!ref) return false;
  if (ref.provider === 'google_drive') return Boolean(ref.fileId);
  if (ref.provider === 'supabase') return Boolean(ref.bucket && ref.path);
  return false;
}
