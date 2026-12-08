// src/lib/storage/cachePolicy.config.ts

import type { ExportType } from '@/lib/config/exports.config';

/**
 * Semantic cache policy labels — abstracted from concrete HTTP-Cache-Control headers.
 *
 * - `immutable-long`: file content never changes after creation (images, finalized videos).
 *   Safe to cache for very long periods with `immutable` directive.
 * - `mutable-short`: file may be regenerated/replaced (audio, PDF). Cache briefly.
 * - `no-cache`: not a real file (pipeline tracker, metadata-only export). Do not cache.
 */
export type CachePolicy = 'immutable-long' | 'mutable-short' | 'no-cache';

/**
 * Cache policy per export type.
 *
 * `satisfies` enforces exhaustiveness — adding a new ExportType without
 * a policy entry is a compile-time error.
 */
export const CACHE_POLICIES = {
  // Immutable user-content (final renders, generated images)
  'section-image': 'immutable-long',
  'section-image-variant': 'immutable-long',
  'section-image-masking': 'immutable-long',
  'character-image': 'immutable-long',
  'character-image-variant': 'immutable-long',
  'thumbnail': 'immutable-long',
  'thumbnail-compose': 'immutable-long',
  'moment-video': 'immutable-long',
  'story-video': 'immutable-long',
  'story-video-teaser': 'immutable-long',
  'user-video': 'immutable-long',
  'audio-asset-sfx': 'immutable-long',
  'audio-asset-music': 'immutable-long',

  // Mutable user-content (may be regenerated)
  'pdf': 'mutable-short',
  'epub': 'mutable-short',
  'section-audio': 'mutable-short',
  'book-audio': 'mutable-short',
  'translated-section-audio': 'mutable-short',
  'audio-master': 'mutable-short', // Re-mastering replaces in place

  // Pipeline-tracker / metadata-only entries (no actual file payload)
  'karaoke-timestamps': 'no-cache',
  'section-translation': 'no-cache',
  'voice-timeline': 'no-cache',
  'agent-book-creation': 'no-cache',
  'agent-book-pipeline': 'no-cache',
  'agent-export-studio-pipeline': 'no-cache',
  'agent-timeline-pipeline': 'no-cache',
} as const satisfies Record<ExportType, CachePolicy>;

/**
 * Translate a semantic cache policy into an HTTP `Cache-Control` header value.
 *
 * Single source of truth — change TTLs here, not at call sites.
 */
export function policyToCacheControl(policy: CachePolicy): string {
  switch (policy) {
    case 'immutable-long':
      return 'public, max-age=604800, immutable'; // 7 days
    case 'mutable-short':
      return 'public, max-age=3600'; // 1 hour
    case 'no-cache':
      return 'no-store';
  }
}

/**
 * Convenience: resolve cache-control header directly from an export type.
 */
export function cacheControlForExportType(exportType: ExportType): string {
  return policyToCacheControl(CACHE_POLICIES[exportType]);
}
