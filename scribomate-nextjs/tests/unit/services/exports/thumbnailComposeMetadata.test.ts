/**
 * Tests for thumbnail compose metadata helpers
 */

import { describe, it, expect } from 'vitest';
import {
  createThumbnailComposeMetadata,
  isThumbnailComposeMetadata,
  extractThumbnailComposeMetadata,
  isThumbnailMetadata,
} from '@/lib/services/exports/exportJobMetadata.types';

describe('thumbnailComposeMetadata', () => {
  describe('createThumbnailComposeMetadata', () => {
    it('should create metadata with all fields', () => {
      const metadata = createThumbnailComposeMetadata({
        aspect_ratio: '16:9',
        preset_id: 'youtube-thumbnail',
        overlay_preset_id: 'banner-bottom',
        overlay_color: '#000000',
        overlay_opacity: 0.5,
        title_text: 'My Title',
        subtitle_text: 'My Subtitle',
        source_image_path: 'user123/book456/moments/img.png',
      });

      expect(metadata.thumbnailCompose).toBeDefined();
      expect(metadata.thumbnailCompose.aspect_ratio).toBe('16:9');
      expect(metadata.thumbnailCompose.overlay_preset_id).toBe('banner-bottom');
      expect(metadata.thumbnailCompose.overlay_color).toBe('#000000');
      expect(metadata.thumbnailCompose.overlay_opacity).toBe(0.5);
      expect(metadata.thumbnailCompose.title_text).toBe('My Title');
      expect(metadata.thumbnailCompose.source_image_path).toBe('user123/book456/moments/img.png');
    });

    it('should create metadata with minimal fields', () => {
      const metadata = createThumbnailComposeMetadata({});
      expect(metadata.thumbnailCompose).toBeDefined();
      expect(metadata.thumbnailCompose.aspect_ratio).toBeUndefined();
      expect(metadata.thumbnailCompose.overlay_preset_id).toBeUndefined();
    });
  });

  describe('isThumbnailComposeMetadata', () => {
    it('should return true for compose metadata', () => {
      const metadata = createThumbnailComposeMetadata({ aspect_ratio: '16:9' });
      expect(isThumbnailComposeMetadata(metadata)).toBe(true);
    });

    it('should return false for regular thumbnail metadata', () => {
      const metadata = { thumbnail: { prompt: 'test' } };
      expect(isThumbnailComposeMetadata(metadata)).toBe(false);
    });

    it('should return false for other metadata types', () => {
      const metadata = { audio: { format: 'mp3' } };
      expect(isThumbnailComposeMetadata(metadata as never)).toBe(false);
    });
  });

  describe('extractThumbnailComposeMetadata', () => {
    it('should extract compose metadata', () => {
      const metadata = createThumbnailComposeMetadata({
        overlay_preset_id: 'vignette',
        overlay_opacity: 0.7,
      });
      const extracted = extractThumbnailComposeMetadata(metadata);
      expect(extracted).not.toBeNull();
      expect(extracted!.overlay_preset_id).toBe('vignette');
      expect(extracted!.overlay_opacity).toBe(0.7);
    });

    it('should return null for non-compose metadata', () => {
      const metadata = { thumbnail: { prompt: 'test' } };
      expect(extractThumbnailComposeMetadata(metadata)).toBeNull();
    });

    it('should return null for null/undefined', () => {
      expect(extractThumbnailComposeMetadata(null)).toBeNull();
      expect(extractThumbnailComposeMetadata(undefined)).toBeNull();
    });
  });

  describe('type discrimination', () => {
    it('should not confuse compose with regular thumbnail', () => {
      const compose = createThumbnailComposeMetadata({ aspect_ratio: '16:9' });
      expect(isThumbnailComposeMetadata(compose)).toBe(true);
      expect(isThumbnailMetadata(compose)).toBe(false);
    });
  });
});
