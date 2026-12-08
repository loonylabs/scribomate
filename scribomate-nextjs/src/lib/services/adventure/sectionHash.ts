/**
 * sectionHash — deterministic content hash for partial cache invalidation.
 *
 * The AdventurePrepPipeline stores a hash of each section's source content
 * (`selected_draft.content || drafts[0].content`) alongside the compressed
 * summary. On re-run, the pipeline re-hashes the current source content
 * and skips compress-spawn for sections whose hash already matches a
 * stored entry. Only Section-Rewrites (which change the hash) trigger a
 * fresh compress.
 *
 * Algorithm: FNV-1a 64-bit (BigInt). Not crypto-grade — collision-resistant
 * enough for a cache key over short strings. Output is a 16-char hex.
 */

const FNV_OFFSET_64 = BigInt('0xcbf29ce484222325');
const FNV_PRIME_64 = BigInt('0x100000001b3');
const FNV_MASK_64 = BigInt('0xffffffffffffffff');

/**
 * Hash a UTF-8 string with FNV-1a 64-bit. Returns 16-char lowercase hex.
 */
export function hashSectionContent(content: string): string {
  let hash = FNV_OFFSET_64;
  const bytes = new TextEncoder().encode(content);
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * FNV_PRIME_64) & FNV_MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Resolve the canonical source content of a section row (DB shape from
 * `cnt_book_sections`). Falls back to `drafts[0]` if no selected_draft.
 * Returns null when no content can be derived — callers should treat
 * that section as "missing" and skip compression.
 */
export function resolveSectionContent(row: {
  selected_draft?: { content?: string | null } | null;
  drafts?: Array<{ content?: string | null }> | null;
}): string | null {
  const selected = row.selected_draft?.content;
  if (typeof selected === 'string' && selected.trim().length > 0) {
    return selected;
  }
  const first = Array.isArray(row.drafts) ? row.drafts[0]?.content : null;
  if (typeof first === 'string' && first.trim().length > 0) {
    return first;
  }
  return null;
}
