import { describe, it, expect, beforeEach } from 'vitest';
import {
  setCachedFile,
  getCachedFile,
  sweepExpiredFiles,
  getFileCacheSize,
  __clearFileCacheForTests,
} from '@/lib/storage/internalProxyFileCache';

const TTL_MS = 5 * 60 * 1000;

describe('internalProxyFileCache', () => {
  beforeEach(() => __clearFileCacheForTests());

  it('stores and retrieves a buffer', () => {
    setCachedFile('f1', Buffer.from('hello'), 'video/mp4');
    expect(getCachedFile('f1')?.mimeType).toBe('video/mp4');
    expect(getFileCacheSize()).toBe(1);
    expect(getCachedFile('missing')).toBeUndefined();
  });

  it('sweep KEEPS a fresh entry — an active render must not lose warm assets', () => {
    setCachedFile('f1', Buffer.from('x'), 'video/mp4');
    // Sweep at insert time and just before the TTL — entry must survive.
    expect(sweepExpiredFiles(Date.now())).toBe(0);
    expect(sweepExpiredFiles(Date.now() + TTL_MS - 1000)).toBe(0);
    expect(getFileCacheSize()).toBe(1);
  });

  it('sweep REMOVES an entry older than the TTL (the retention fix)', () => {
    setCachedFile('f1', Buffer.from('x'), 'video/mp4');
    setCachedFile('f2', Buffer.from('y'), 'audio/mpeg');
    const evicted = sweepExpiredFiles(Date.now() + TTL_MS + 1000);
    expect(evicted).toBe(2);
    expect(getFileCacheSize()).toBe(0);
  });
});
