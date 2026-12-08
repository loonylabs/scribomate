/**
 * In-memory file cache for the internal storage proxy (Remotion render path).
 *
 * Extracted from `src/app/api/storage/internal-proxy/route.ts` because Next.js 16
 * rejects non-handler exports from route files — a standalone module lets the
 * proxy, the debug-memory endpoint (`.size`) and unit tests reach the cache.
 *
 * Holds real Video/Audio `Buffer`s (off-heap `external`/`arrayBuffers`), so
 * retention matters. TTL is 5 min — long enough that the 8 parallel Remotion
 * tabs of one render share warm assets, short enough to release afterwards.
 *
 * MEMORY FIX (2026-07): previously the only sweep ran inside `setCachedFile`
 * and ONLY when `size > 50`. A render that left ≤ 50 fresh entries never
 * triggered it, so large buffers stayed resident until the next write or a
 * restart. Now a `unref()`'d interval sweeps expired entries on a timer,
 * independent of writes — the TTL is enforced reliably. TTL itself is
 * unchanged, so an active render (< 5 min) never loses an entry it still needs.
 */

interface CachedFile {
  buffer: Buffer;
  mimeType: string;
  timestamp: number;
}

const FILE_CACHE = new Map<string, CachedFile>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SWEEP_INTERVAL_MS = 60 * 1000; // sweep expired entries every 60s

export function getCachedFile(fileId: string): CachedFile | undefined {
  const entry = FILE_CACHE.get(fileId);
  if (!entry) return undefined;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    FILE_CACHE.delete(fileId);
    return undefined;
  }
  return entry;
}

export function setCachedFile(fileId: string, buffer: Buffer, mimeType: string): void {
  FILE_CACHE.set(fileId, { buffer, mimeType, timestamp: Date.now() });
}

/**
 * Remove all entries older than the TTL. Pure + `now`-injectable for tests.
 * Returns the number of entries evicted.
 */
export function sweepExpiredFiles(now: number = Date.now()): number {
  let evicted = 0;
  for (const [key, val] of FILE_CACHE) {
    if (now - val.timestamp > CACHE_TTL_MS) {
      FILE_CACHE.delete(key);
      evicted++;
    }
  }
  return evicted;
}

/** Current entry count — for the debug-memory endpoint. Never exposes contents. */
export function getFileCacheSize(): number {
  return FILE_CACHE.size;
}

/** Test-only: reset cache state between cases. */
export function __clearFileCacheForTests(): void {
  FILE_CACHE.clear();
}

// Time-based sweep, guarded against duplicate registration under HMR /
// multi-evaluation, and `unref()`'d so it never keeps the process alive.
declare global {
  // eslint-disable-next-line no-var
  var __internalProxyFileCacheSweeper: ReturnType<typeof setInterval> | undefined;
}

if (typeof setInterval !== 'undefined' && !globalThis.__internalProxyFileCacheSweeper) {
  const timer = setInterval(() => {
    sweepExpiredFiles();
  }, SWEEP_INTERVAL_MS);
  timer.unref?.();
  globalThis.__internalProxyFileCacheSweeper = timer;
}
