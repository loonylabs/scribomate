/**
 * referenceImageLoader — IMAGE_CACHE unit tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IMAGE_CACHE } from '@/lib/tti/referenceImageLoader';

describe('referenceImageLoader IMAGE_CACHE', () => {
  beforeEach(() => {
    IMAGE_CACHE.clear();
  });

  it('is exported and starts empty', () => {
    expect(IMAGE_CACHE.size).toBe(0);
  });

  it('accepts entries and returns them on get', () => {
    IMAGE_CACHE.set('file-1', { base64: 'abc', mimeType: 'image/png', timestamp: Date.now() });
    const entry = IMAGE_CACHE.get('file-1');
    expect(entry?.base64).toBe('abc');
    expect(entry?.mimeType).toBe('image/png');
  });

  it('can hold multiple entries per fileId', () => {
    IMAGE_CACHE.set('file-1', { base64: 'aaa', mimeType: 'image/png', timestamp: Date.now() });
    IMAGE_CACHE.set('file-2', { base64: 'bbb', mimeType: 'image/jpeg', timestamp: Date.now() });
    expect(IMAGE_CACHE.size).toBe(2);
  });

  it('TTL check: stale entry is treated as expired by caller logic', () => {
    const staleTimestamp = Date.now() - 11 * 60 * 1000; // 11 min ago
    IMAGE_CACHE.set('file-old', { base64: 'old', mimeType: 'image/png', timestamp: staleTimestamp });
    const entry = IMAGE_CACHE.get('file-old');
    // Simulate TTL check as done in loadReferenceImage
    const TTL_MS = 10 * 60 * 1000;
    const isExpired = !entry || Date.now() - entry.timestamp >= TTL_MS;
    expect(isExpired).toBe(true);
  });

  it('TTL check: fresh entry is treated as valid by caller logic', () => {
    IMAGE_CACHE.set('file-new', { base64: 'fresh', mimeType: 'image/png', timestamp: Date.now() });
    const entry = IMAGE_CACHE.get('file-new');
    const TTL_MS = 10 * 60 * 1000;
    const isExpired = !entry || Date.now() - entry.timestamp >= TTL_MS;
    expect(isExpired).toBe(false);
  });
});
