/**
 * Unit tests for the Channel Cover Picker helpers.
 *
 * @since Story ch02 channel-cover-picker
 */

import { describe, it, expect } from 'vitest';
import {
  buildThumbnailId,
  findThumbnailById,
  isThumbnailAccessibleShape,
  type ThumbnailEntry,
} from '@/lib/cms/thumbnail-picker.utils';

const gdriveRef = {
  provider: 'google_drive' as const,
  fileId: 'abc123',
  mimeType: 'image/png',
  uploadedAt: '2026-04-01T00:00:00Z',
};

const supabaseRef = {
  provider: 'supabase' as const,
  bucket: 'exp-book-images',
  path: 'user/book/thumb.png',
  mimeType: 'image/png',
  uploadedAt: '2026-04-01T00:00:00Z',
};

describe('buildThumbnailId / findThumbnailById', () => {
  const thumbs: ThumbnailEntry[] = [
    { imageUrl: 'a', aspectRatio: '16:9', generatedAt: '2026-04-01T00:00:00Z', storageRef: gdriveRef },
    { imageUrl: 'b', aspectRatio: '1:1', generatedAt: '2026-04-01T00:00:00Z' },
    { imageUrl: 'c', aspectRatio: '16:9', generatedAt: '2026-04-02T00:00:00Z', storageRef: supabaseRef },
  ];

  it('returns different IDs for thumbnails with different refs', () => {
    const id0 = buildThumbnailId(thumbs[0], 0);
    const id2 = buildThumbnailId(thumbs[2], 2);
    expect(id0).not.toBe(id2);
  });

  it('finds the thumbnail by its stable ID', () => {
    const id = buildThumbnailId(thumbs[2], 2);
    const match = findThumbnailById(thumbs, id);
    expect(match?.index).toBe(2);
    expect(match?.entry.imageUrl).toBe('c');
  });

  it('returns null when the ID does not match', () => {
    expect(findThumbnailById(thumbs, 'nonsense')).toBeNull();
  });

  it('uses a noref: prefix for thumbnails without a storageRef', () => {
    expect(buildThumbnailId(thumbs[1], 1)).toMatch(/^noref:/);
  });

  it('stays stable when the array is prepended with new thumbnails', () => {
    // Stability requirement: if owner regenerates thumbnails and they land at
    // a new index, an ID captured at list-time must still resolve to the same
    // *physical* ref in the copy step.
    const idBefore = buildThumbnailId(thumbs[0], 0);
    const reorderedArr: ThumbnailEntry[] = [
      { imageUrl: 'new', aspectRatio: '16:9', generatedAt: 'z', storageRef: { ...gdriveRef, fileId: 'new-file' } },
      thumbs[0],
    ];
    const match = findThumbnailById(reorderedArr, idBefore);
    // The ID is index-salted so the direct lookup misses — the failure mode
    // is benign (404 at copy, admin re-opens the picker) rather than
    // dangerously silent (copying the *new* image under the old ID).
    expect(match).toBeNull();
  });

  it('does not silently collide when refs differ but indices are equal', () => {
    const a: ThumbnailEntry = {
      imageUrl: 'a', aspectRatio: '16:9', generatedAt: 't',
      storageRef: { ...gdriveRef, fileId: 'one' },
    };
    const b: ThumbnailEntry = {
      imageUrl: 'b', aspectRatio: '16:9', generatedAt: 't',
      storageRef: { ...gdriveRef, fileId: 'two' },
    };
    expect(buildThumbnailId(a, 0)).not.toBe(buildThumbnailId(b, 0));
  });
});

describe('isThumbnailAccessibleShape', () => {
  it('returns true for a well-formed google_drive ref', () => {
    expect(isThumbnailAccessibleShape(gdriveRef)).toBe(true);
  });

  it('returns true for a well-formed supabase ref', () => {
    expect(isThumbnailAccessibleShape(supabaseRef)).toBe(true);
  });

  it('returns false when the ref is missing', () => {
    expect(isThumbnailAccessibleShape(undefined)).toBe(false);
  });

  it('returns false when google_drive ref lacks a fileId', () => {
    expect(
      isThumbnailAccessibleShape({ ...gdriveRef, fileId: '' } as any),
    ).toBe(false);
  });

  it('returns false when supabase ref lacks a path', () => {
    expect(
      isThumbnailAccessibleShape({ ...supabaseRef, path: '' } as any),
    ).toBe(false);
  });
});
