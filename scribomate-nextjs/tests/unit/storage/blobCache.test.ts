/**
 * blobCache — unit tests.
 *
 * Covers ref-counting, concurrent-fetch dedup, LRU eviction, and failure
 * paths for the shared module-singleton cache.
 *
 * `URL.createObjectURL` / `URL.revokeObjectURL` are stubbed to avoid the
 * jsdom limitation (no real object-URL support).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  acquire,
  release,
  clear,
  getStats,
  __setMaxBytesForTests,
  __resetMaxBytesForTests,
} from '@/lib/storage/blobCache';

// ---------------- jsdom shims ----------------

let urlCounter = 0;
const revokedUrls: string[] = [];

beforeEach(() => {
  urlCounter = 0;
  revokedUrls.length = 0;
  globalThis.URL.createObjectURL = vi.fn(() => `blob:mock-${++urlCounter}`);
  globalThis.URL.revokeObjectURL = vi.fn((url: string) => {
    revokedUrls.push(url);
  });
  clear();
  __resetMaxBytesForTests();
});

afterEach(() => {
  clear();
  __resetMaxBytesForTests();
  vi.restoreAllMocks();
});

function makeBlob(size: number): Blob {
  // jsdom Blob respects the byte length of the data passed
  return new Blob([new Uint8Array(size)]);
}

// ---------------- Tests ----------------

describe('blobCache.acquire', () => {
  it('fetches once and returns the same URL for two concurrent acquires', async () => {
    const fetcher = vi.fn(async () => makeBlob(100));

    const [a, b] = await Promise.all([
      acquire('file-1', fetcher),
      acquire('file-1', fetcher),
    ]);

    expect(a).toBe(b);
    expect(a).toMatch(/^blob:mock-/);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getStats().activeRefs).toBe(2);
  });

  it('returns cached URL on subsequent acquire after first resolves', async () => {
    const fetcher = vi.fn(async () => makeBlob(50));

    const a = await acquire('file-2', fetcher);
    const b = await acquire('file-2', fetcher);

    expect(a).toBe(b);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getStats().activeRefs).toBe(2);
  });

  it('allows re-acquiring after failed fetch (entry is cleared on error)', async () => {
    const fetcher = vi
      .fn()
      .mockImplementationOnce(async () => {
        throw new Error('network error');
      })
      .mockImplementationOnce(async () => makeBlob(10));

    await expect(acquire('file-err', fetcher)).rejects.toThrow('network error');
    expect(getStats().entries).toBe(0);

    const url = await acquire('file-err', fetcher);
    expect(url).toMatch(/^blob:mock-/);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('blobCache.release', () => {
  it('decrements ref count (never revokes below zero)', async () => {
    const fetcher = vi.fn(async () => makeBlob(10));
    await acquire('f', fetcher);
    await acquire('f', fetcher);
    expect(getStats().activeRefs).toBe(2);

    release('f');
    expect(getStats().activeRefs).toBe(1);
    release('f');
    expect(getStats().activeRefs).toBe(0);
    release('f'); // no-op at zero
    expect(getStats().activeRefs).toBe(0);
  });

  it('is a no-op for unknown fileIds', () => {
    expect(() => release('never-acquired')).not.toThrow();
  });

  it('does NOT immediately revoke when refCount hits zero', async () => {
    const fetcher = vi.fn(async () => makeBlob(10));
    await acquire('f', fetcher);
    release('f');
    expect(revokedUrls).toHaveLength(0);
    // Entry still in cache with blobUrl present
    expect(getStats().entries).toBe(1);
  });
});

describe('blobCache LRU eviction', () => {
  it('evicts least-recently-touched entry with refCount === 0 when budget exceeded', async () => {
    __setMaxBytesForTests(150); // tiny budget

    const fetcher = (size: number) => async () => makeBlob(size);
    const urlA = await acquire('a', fetcher(50));
    release('a');
    // Advance "time" by touching next entry later
    const urlB = await acquire('b', fetcher(50));
    release('b');
    // Now adding c (size 70) pushes total to 170 > 150 → evicts oldest = a
    const urlC = await acquire('c', fetcher(70));

    expect(revokedUrls).toContain(urlA);
    expect(revokedUrls).not.toContain(urlB);
    expect(revokedUrls).not.toContain(urlC);
    expect(getStats().entries).toBe(2);
  });

  it('never evicts entries with refCount > 0, even if over budget', async () => {
    __setMaxBytesForTests(100);

    const fetcher = (size: number) => async () => makeBlob(size);

    const urlA = await acquire('a', fetcher(60)); // do NOT release
    const urlB = await acquire('b', fetcher(60)); // do NOT release → over budget

    // Both should still be present — cache stays over-budget because nothing is evictable
    expect(revokedUrls).toHaveLength(0);
    expect(getStats().entries).toBe(2);
    expect(getStats().totalBytes).toBe(120);
  });

  it('re-refreshes LRU position on re-acquire', async () => {
    __setMaxBytesForTests(120);
    const fetcher = (size: number) => async () => makeBlob(size);

    await acquire('a', fetcher(50));
    release('a');
    await acquire('b', fetcher(50));
    release('b');
    // Re-touch 'a' — it becomes most-recently-used
    await acquire('a', fetcher(50));
    release('a');

    // Add 'c' (size 50) pushes us to 150 > 120 → oldest is now 'b', not 'a'
    await acquire('c', fetcher(50));

    const remaining = getStats().entries;
    expect(remaining).toBe(2);
    // 'b' should have been evicted
    expect(revokedUrls).toHaveLength(1);
  });
});

describe('blobCache.clear', () => {
  it('revokes all URLs and resets stats', async () => {
    const fetcher = async () => makeBlob(20);
    const u1 = await acquire('a', fetcher);
    const u2 = await acquire('b', fetcher);

    clear();

    expect(revokedUrls).toContain(u1);
    expect(revokedUrls).toContain(u2);
    expect(getStats().entries).toBe(0);
    expect(getStats().totalBytes).toBe(0);
  });
});

describe('blobCache.getStats', () => {
  it('reports entries, totalBytes, maxBytes, activeRefs', async () => {
    __setMaxBytesForTests(1024 * 1024);
    const fetcher = async () => makeBlob(100);
    await acquire('a', fetcher);
    await acquire('b', fetcher);
    await acquire('a', fetcher); // refCount 2

    const stats = getStats();
    expect(stats.entries).toBe(2);
    expect(stats.totalBytes).toBe(200);
    expect(stats.maxBytes).toBe(1024 * 1024);
    expect(stats.activeRefs).toBe(3);
  });
});
