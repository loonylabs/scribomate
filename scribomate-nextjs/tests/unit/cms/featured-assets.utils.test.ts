/**
 * Unit tests for featured-book-assets path helpers.
 *
 * @since Story ch01 channel-cover-foundation
 */

import { describe, it, expect } from 'vitest';
import {
  buildFeaturedAssetPath,
  coverExtensionFromMime,
} from '@/lib/cms/featured-assets.utils';

describe('buildFeaturedAssetPath', () => {
  it('returns book.pdf for pdf type regardless of mime', () => {
    expect(buildFeaturedAssetPath('kids', 'my-book', 'pdf')).toBe('kids/my-book/book.pdf');
    expect(buildFeaturedAssetPath('kids', 'my-book', 'pdf', 'image/png')).toBe('kids/my-book/book.pdf');
  });

  it('returns audio.mp3 for audio type regardless of mime', () => {
    expect(buildFeaturedAssetPath('kids', 'my-book', 'audio')).toBe('kids/my-book/audio.mp3');
    expect(buildFeaturedAssetPath('kids', 'my-book', 'audio', 'audio/wav')).toBe('kids/my-book/audio.mp3');
  });

  it('returns cover.jpg for image/jpeg', () => {
    expect(buildFeaturedAssetPath('kids', 'my-book', 'cover', 'image/jpeg')).toBe('kids/my-book/cover.jpg');
  });

  it('returns cover.png for image/png', () => {
    expect(buildFeaturedAssetPath('kids', 'my-book', 'cover', 'image/png')).toBe('kids/my-book/cover.png');
  });

  it('returns cover.webp for image/webp', () => {
    expect(buildFeaturedAssetPath('kids', 'my-book', 'cover', 'image/webp')).toBe('kids/my-book/cover.webp');
  });

  it('falls back to cover.jpg for unknown or missing mime', () => {
    expect(buildFeaturedAssetPath('kids', 'my-book', 'cover')).toBe('kids/my-book/cover.jpg');
    expect(buildFeaturedAssetPath('kids', 'my-book', 'cover', 'image/gif')).toBe('kids/my-book/cover.jpg');
    expect(buildFeaturedAssetPath('kids', 'my-book', 'cover', '')).toBe('kids/my-book/cover.jpg');
  });
});

describe('coverExtensionFromMime', () => {
  it('maps known image MIME types to their extensions', () => {
    expect(coverExtensionFromMime('image/jpeg')).toBe('jpg');
    expect(coverExtensionFromMime('image/png')).toBe('png');
    expect(coverExtensionFromMime('image/webp')).toBe('webp');
  });

  it('falls back to jpg for unknown MIME types', () => {
    expect(coverExtensionFromMime()).toBe('jpg');
    expect(coverExtensionFromMime('image/gif')).toBe('jpg');
    expect(coverExtensionFromMime('application/pdf')).toBe('jpg');
  });
});
