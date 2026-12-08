/**
 * Audio Assets Zod Schemas
 *
 * Validation schemas for admin audio asset management (generate, upload, update).
 * Used by /api/admin/audio-assets/ routes.
 */

import { z } from 'zod';

/**
 * Audio asset type — maps to export types
 */
export const audioAssetTypeSchema = z.enum(['sfx', 'music']);
export type AudioAssetType = z.infer<typeof audioAssetTypeSchema>;

/**
 * Audio asset source
 */
export const audioAssetSourceSchema = z.enum(['generated', 'uploaded']);
export type AudioAssetSource = z.infer<typeof audioAssetSourceSchema>;

/**
 * SFX categories (directory names in sound-effects bucket)
 */
export const sfxCategorySchema = z.enum([
  'impacts',
  'transitions',
  'ambient',
  'nature',
  'ui',
  'voice',
  'foley',
  'sci-fi',
  'horror',
  'comedy',
]);

/**
 * Music categories (directory names in background-music bucket)
 */
export const musicCategorySchema = z.enum([
  'cinematic',
  'ambient',
  'upbeat',
  'classical',
  'electronic',
  'piano',
  'orchestral',
  'relaxing',
  'dramatic',
  'adventure',
]);

/**
 * Category schema (discriminated by asset type)
 */
export const audioCategorySchema = z.string().min(1).max(50);

/**
 * Generate audio asset request (admin only)
 */
export const generateAudioAssetSchema = z.object({
  /** Asset type */
  type: audioAssetTypeSchema,
  /** AI generation prompt */
  prompt: z.string().min(3).max(500),
  /** Display name for the asset */
  displayName: z.string().min(1).max(100),
  /** Category for organization */
  category: audioCategorySchema,
  /** Duration in seconds (SFX: 0.5-30, Music: 3-600) */
  durationSeconds: z.number().min(0.5).max(600).optional(),
  /** Optional tags */
  tags: z.array(z.string().max(50)).max(10).optional(),
  /** Whether to generate a seamless loop (SFX only) */
  loop: z.boolean().optional(),
}).refine(
  (data) => {
    if (data.type === 'sfx' && data.durationSeconds && data.durationSeconds > 30) {
      return false;
    }
    return true;
  },
  { message: 'SFX duration cannot exceed 30 seconds', path: ['durationSeconds'] }
);

export type GenerateAudioAssetInput = z.infer<typeof generateAudioAssetSchema>;

/**
 * Upload audio asset request (admin only)
 * Note: File is sent as FormData, these are the additional fields.
 */
export const uploadAudioAssetSchema = z.object({
  /** Asset type */
  type: audioAssetTypeSchema,
  /** Display name for the asset */
  displayName: z.string().min(1).max(100),
  /** Category for organization */
  category: audioCategorySchema,
  /** Duration in seconds (extracted client-side) */
  durationSeconds: z.number().min(0).optional(),
  /** Optional tags */
  tags: z.array(z.string().max(50)).max(10).optional(),
});

export type UploadAudioAssetInput = z.infer<typeof uploadAudioAssetSchema>;

/**
 * Update audio asset metadata (admin only)
 */
export const updateAudioAssetSchema = z.object({
  /** Updated display name */
  displayName: z.string().min(1).max(100).optional(),
  /** Updated category */
  category: audioCategorySchema.optional(),
  /** Updated tags */
  tags: z.array(z.string().max(50)).max(10).optional(),
  /** Updated duration (e.g., after manual measurement) */
  durationSeconds: z.number().min(0).optional(),
});

export type UpdateAudioAssetInput = z.infer<typeof updateAudioAssetSchema>;

/**
 * List audio assets query params
 */
export const listAudioAssetsQuerySchema = z.object({
  /** Filter by type */
  type: audioAssetTypeSchema.optional(),
  /** Filter by category */
  category: z.string().optional(),
  /** Filter by source */
  source: audioAssetSourceSchema.optional(),
});

export type ListAudioAssetsQuery = z.infer<typeof listAudioAssetsQuerySchema>;
