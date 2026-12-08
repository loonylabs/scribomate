// src/lib/storage/blobCache.ts

/**
 * Module-level singleton blob cache.
 *
 * Purpose: consumers acquire a blob-URL by fileId, optionally sharing a single
 * in-flight fetch for concurrent callers. Every `acquire()` bumps a ref-count;
 * `release()` decrements it. Entries with `refCount === 0` are eviction
 * candidates once the cache exceeds its memory budget (LRU).
 *
 * Why module-level?
 * A single tab → single cache. React Strict-Mode double-invokes effects on
 * mount; because acquire/release are balanced and idempotent (same fileId
 * resolves to the same cached entry), double-invocation is safe.
 *
 * HMR note: during dev HMR, the module reloads and the cache is reset.
 * That's fine — blobs are session-scoped anyway.
 */

type CacheEntry = {
  fileId: string;
  blobUrl: string;           // empty string while fetch is in-flight
  sizeBytes: number;
  refCount: number;
  lastTouched: number;       // ms since epoch
  fetchPromise?: Promise<string>;
};

type Fetcher = () => Promise<Blob>;

const cache: Map<string, CacheEntry> = new Map();
let totalBytes = 0;

const DEFAULT_MAX_MB = 200;

function resolveMaxBytes(): number {
  const raw = process.env.NEXT_PUBLIC_BLOB_CACHE_MAX_MB;
  const mb = raw ? Number(raw) : DEFAULT_MAX_MB;
  return Number.isFinite(mb) && mb > 0
    ? mb * 1024 * 1024
    : DEFAULT_MAX_MB * 1024 * 1024;
}

let maxBytes = resolveMaxBytes();

/**
 * Acquire a blob-URL for the given fileId. Increments ref-count.
 *
 * - If the entry is already cached and resolved → returns its URL immediately.
 * - If a fetch is already in-flight for this fileId → returns that in-flight
 *   promise (dedup — at most one network request per fileId).
 * - Otherwise starts a new fetch via `fetcher`, caches the entry.
 *
 * On fetch failure the entry is removed from the cache (the rejected promise
 * is propagated) so the next `acquire()` retries. Ref-counting on failure:
 * the caller is expected NOT to call `release()` if the promise rejects
 * (matches the hook's error-handling path).
 */
export async function acquire(fileId: string, fetcher: Fetcher): Promise<string> {
  const existing = cache.get(fileId);
  if (existing) {
    existing.refCount++;
    existing.lastTouched = Date.now();
    if (existing.fetchPromise) return existing.fetchPromise;
    return existing.blobUrl;
  }

  const entry: CacheEntry = {
    fileId,
    blobUrl: '',
    sizeBytes: 0,
    refCount: 1,
    lastTouched: Date.now(),
  };
  cache.set(fileId, entry);

  const fetchPromise: Promise<string> = (async () => {
    try {
      const blob = await fetcher();
      // Re-check entry in case it was cleared while fetch was in-flight
      const live = cache.get(fileId);
      if (!live) {
        // Cache cleared (e.g. test reset). Revoke the blob immediately.
        const orphanUrl = URL.createObjectURL(blob);
        URL.revokeObjectURL(orphanUrl);
        throw new Error('Cache entry evicted during fetch');
      }
      live.blobUrl = URL.createObjectURL(blob);
      live.sizeBytes = blob.size;
      totalBytes += blob.size;
      live.fetchPromise = undefined;
      evictIfNeeded();
      return live.blobUrl;
    } catch (err) {
      // Remove failed entry so next acquire retries from scratch
      cache.delete(fileId);
      throw err;
    }
  })();

  entry.fetchPromise = fetchPromise;
  return fetchPromise;
}

/**
 * Decrement ref-count for the given fileId. Idempotent for unknown IDs.
 *
 * Does NOT revoke the blob immediately — LRU decides when to free. A later
 * `acquire()` for the same fileId can still hit the cache while refCount
 * was at 0, avoiding a re-download for rapid mount/unmount cycles.
 */
export function release(fileId: string): void {
  const entry = cache.get(fileId);
  if (!entry) return;
  entry.refCount = Math.max(0, entry.refCount - 1);
}

/**
 * Evict least-recently-touched entries with `refCount === 0` until total
 * cached bytes fit within the budget. Active entries (refCount > 0) are
 * never evicted.
 *
 * If no evictable entries exist but budget is exceeded, the cache stays
 * over-budget — callers continue to function; the next release() triggers
 * eviction.
 */
function evictIfNeeded(): void {
  if (totalBytes <= maxBytes) return;
  const candidates = Array.from(cache.values())
    .filter((e) => e.refCount === 0 && e.blobUrl)
    .sort((a, b) => a.lastTouched - b.lastTouched);

  for (const e of candidates) {
    if (totalBytes <= maxBytes) break;
    URL.revokeObjectURL(e.blobUrl);
    totalBytes -= e.sizeBytes;
    cache.delete(e.fileId);
  }
}

/**
 * Revoke all cached blob URLs and reset the cache. Intended for tests
 * and hard-resets (e.g. on user sign-out).
 */
export function clear(): void {
  for (const e of cache.values()) {
    if (e.blobUrl) URL.revokeObjectURL(e.blobUrl);
  }
  cache.clear();
  totalBytes = 0;
}

/**
 * Cache statistics — for instrumentation and test assertions.
 */
export function getStats(): {
  entries: number;
  totalBytes: number;
  maxBytes: number;
  activeRefs: number;
} {
  let activeRefs = 0;
  for (const e of cache.values()) activeRefs += e.refCount;
  return { entries: cache.size, totalBytes, maxBytes, activeRefs };
}

/**
 * Override the memory budget at runtime. Intended for tests only.
 * In production, set `NEXT_PUBLIC_BLOB_CACHE_MAX_MB` before process start.
 */
export function __setMaxBytesForTests(bytes: number): void {
  maxBytes = bytes;
}

/**
 * Reset budget to env-derived default. For tests.
 */
export function __resetMaxBytesForTests(): void {
  maxBytes = resolveMaxBytes();
}
