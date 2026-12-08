import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  folderCacheGet,
  folderCacheSet,
  clearFolderCache,
  getFolderCacheSize,
} from '@/lib/storage/gdrive-folder-manager';

describe('folderCache (gdrive-folder-manager)', () => {
  beforeEach(() => clearFolderCache());
  afterEach(() => vi.useRealTimers());

  it('returns null for a missing key', () => {
    expect(folderCacheGet('nope')).toBeNull();
  });

  it('stores and retrieves a folder id', () => {
    folderCacheSet('userA:Books/b1', 'folder-123');
    expect(folderCacheGet('userA:Books/b1')).toBe('folder-123');
    expect(getFolderCacheSize()).toBe(1);
  });

  it('scopes by user — no cross-user cache hit', () => {
    folderCacheSet('userA:Books/b1', 'folder-A');
    expect(folderCacheGet('userB:Books/b1')).toBeNull();
    expect(folderCacheGet('userA:Books/b1')).toBe('folder-A');
  });

  it('expires an entry after the 1h TTL (preserves stale-folder flushing)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    folderCacheSet('userA:Books/b1', 'folder-123');
    expect(folderCacheGet('userA:Books/b1')).toBe('folder-123');
    vi.setSystemTime(new Date('2026-01-01T01:00:01Z')); // +1h1s
    expect(folderCacheGet('userA:Books/b1')).toBeNull();
  });

  it('does NOT refresh the TTL on use — a used folder still expires and gets re-resolved', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    folderCacheSet('userA:Books/b1', 'folder-123');
    vi.setSystemTime(new Date('2026-01-01T00:59:00Z'));
    expect(folderCacheGet('userA:Books/b1')).toBe('folder-123'); // used at 59min
    // Expiry is measured from INSERT, not last access:
    vi.setSystemTime(new Date('2026-01-01T01:00:01Z'));
    expect(folderCacheGet('userA:Books/b1')).toBeNull();
  });

  it('FIFO backstop caps growth at the max size', () => {
    // MAX is 500 — insert 501 and assert the oldest was evicted.
    for (let i = 0; i < 501; i++) folderCacheSet(`u:${i}`, `f${i}`);
    expect(getFolderCacheSize()).toBe(500);
    expect(folderCacheGet('u:0')).toBeNull(); // oldest evicted
    expect(folderCacheGet('u:500')).toBe('f500'); // newest kept
  });
});
