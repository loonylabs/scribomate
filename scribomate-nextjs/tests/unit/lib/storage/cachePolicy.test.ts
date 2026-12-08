// tests/unit/lib/storage/cachePolicy.test.ts

import { describe, it, expect } from 'vitest';
import {
  CACHE_POLICIES,
  policyToCacheControl,
  cacheControlForExportType,
  type CachePolicy,
} from '@/lib/storage/cachePolicy.config';
import type { ExportType } from '@/lib/config/exports.config';

describe('cachePolicy.config', () => {
  describe('CACHE_POLICIES exhaustiveness', () => {
    // The `satisfies Record<ExportType, CachePolicy>` already guarantees
    // exhaustiveness at compile time. This runtime check protects against
    // type-cast accidents.
    const allExportTypes: ExportType[] = [
      'pdf', 'epub', 'section-audio', 'book-audio',
      'section-image', 'section-image-variant', 'section-image-masking',
      'character-image', 'character-image-variant',
      'moment-video', 'story-video',
      'thumbnail', 'thumbnail-compose',
      'karaoke-timestamps', 'section-translation', 'translated-section-audio',
      'user-video',
      'agent-book-creation', 'agent-book-pipeline',
      'agent-export-studio-pipeline', 'agent-timeline-pipeline',
      'voice-timeline',
      'audio-asset-sfx', 'audio-asset-music',
    ];

    it.each(allExportTypes)('has a policy for export type "%s"', (exportType) => {
      expect(CACHE_POLICIES[exportType]).toBeDefined();
    });

    it('only uses valid CachePolicy values', () => {
      const validPolicies: CachePolicy[] = ['immutable-long', 'mutable-short', 'no-cache'];
      for (const policy of Object.values(CACHE_POLICIES)) {
        expect(validPolicies).toContain(policy);
      }
    });
  });

  describe('policyToCacheControl', () => {
    it('maps immutable-long to 7-day immutable', () => {
      expect(policyToCacheControl('immutable-long')).toBe('public, max-age=604800, immutable');
    });

    it('maps mutable-short to 1-hour public', () => {
      expect(policyToCacheControl('mutable-short')).toBe('public, max-age=3600');
    });

    it('maps no-cache to no-store', () => {
      expect(policyToCacheControl('no-cache')).toBe('no-store');
    });
  });

  describe('cacheControlForExportType', () => {
    it('returns immutable header for finalised images', () => {
      expect(cacheControlForExportType('section-image')).toBe('public, max-age=604800, immutable');
      expect(cacheControlForExportType('character-image')).toBe('public, max-age=604800, immutable');
      expect(cacheControlForExportType('thumbnail')).toBe('public, max-age=604800, immutable');
    });

    it('returns immutable header for finalised videos including story-video', () => {
      expect(cacheControlForExportType('moment-video')).toBe('public, max-age=604800, immutable');
      expect(cacheControlForExportType('story-video')).toBe('public, max-age=604800, immutable');
      expect(cacheControlForExportType('user-video')).toBe('public, max-age=604800, immutable');
    });

    it('returns short cache for regenerable assets (audio, pdf)', () => {
      expect(cacheControlForExportType('section-audio')).toBe('public, max-age=3600');
      expect(cacheControlForExportType('book-audio')).toBe('public, max-age=3600');
      expect(cacheControlForExportType('pdf')).toBe('public, max-age=3600');
      expect(cacheControlForExportType('epub')).toBe('public, max-age=3600');
    });

    it('returns no-store for pipeline-tracker entries', () => {
      expect(cacheControlForExportType('agent-book-pipeline')).toBe('no-store');
      expect(cacheControlForExportType('agent-timeline-pipeline')).toBe('no-store');
      expect(cacheControlForExportType('karaoke-timestamps')).toBe('no-store');
      expect(cacheControlForExportType('section-translation')).toBe('no-store');
    });
  });
});
