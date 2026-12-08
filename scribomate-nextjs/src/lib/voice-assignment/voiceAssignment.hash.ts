/**
 * Content hash utility for voice assignment stale detection.
 *
 * Uses djb2 — a fast non-crypto hash that runs on both client and server
 * without any Web Crypto API dependency.
 */

/**
 * Compute a djb2 hash of the given text.
 * Returns hex string for compact storage.
 */
export function computeContentHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    // hash * 33 + charCode (bit-shift is faster than multiply)
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  // Convert to unsigned 32-bit hex
  return (hash >>> 0).toString(16);
}

/**
 * Check if voice assignments are stale (text has changed since last assignment).
 */
export function isStale(storedHash: string, currentText: string): boolean {
  return storedHash !== computeContentHash(currentText);
}
