/**
 * Settings API Schemas
 *
 * Zod validation schemas for settings-related API endpoints.
 *
 * @module lib/api/schemas/settings
 */

import { z } from 'zod';
import { uuidSchema } from './common.schema';

// =============================================================================
// Image Gallery Schemas
// =============================================================================

/**
 * Query parameters for GET /api/settings/images
 * Supports filtering by book and pagination
 */
export const imageGalleryQuerySchema = z.object({
  /** Filter by specific book ID */
  bookId: uuidSchema.optional(),
  /** Maximum number of images to return */
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Offset for pagination */
  offset: z.coerce.number().int().min(0).default(0),
  /** Filter by export type */
  exportType: z.enum(['character-image', 'section-image']).optional(),
  /** Filter by image origin — R20 */
  source: z.enum(['upload', 'generated']).optional(),
});

export type ImageGalleryQueryInput = z.infer<typeof imageGalleryQuerySchema>;

/**
 * Response schema for image metadata
 */
export const galleryImageSchema = z.object({
  id: uuidSchema,
  bookId: uuidSchema,
  bookTitle: z.string(),
  exportType: z.enum(['character-image', 'section-image']),
  storagePath: z.string(),
  signedUrl: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  daysUntilExpiration: z.number().nullable(),
  expirationStatus: z.enum(['normal', 'warning', 'danger', 'expired']).nullable(),
  metadata: z.object({
    prompt: z.string().optional(),
    model: z.string().optional(),
    characterId: z.string().optional(),
    characterName: z.string().optional(),
    sectionId: z.string().optional(),
    momentId: z.string().optional(),
    momentTitle: z.string().optional(),
    /** Image origin — R20 (records without this field are legacy 'generated') */
    source: z.enum(['upload', 'generated']).optional(),
  }).optional(),
});

export type GalleryImage = z.infer<typeof galleryImageSchema>;

/**
 * Book summary for filter dropdown
 */
export const bookSummarySchema = z.object({
  id: uuidSchema,
  title: z.string(),
  imageCount: z.number(),
});

export type BookSummary = z.infer<typeof bookSummarySchema>;

/**
 * Gallery stats
 */
export const galleryStatsSchema = z.object({
  totalImages: z.number(),
  expiringWithin30Days: z.number(),
});

export type GalleryStats = z.infer<typeof galleryStatsSchema>;

/**
 * Pagination info
 */
export const paginationInfoSchema = z.object({
  limit: z.number(),
  offset: z.number(),
  total: z.number(),
  hasMore: z.boolean(),
});

export type PaginationInfo = z.infer<typeof paginationInfoSchema>;

/**
 * Full gallery response
 */
export const imageGalleryResponseSchema = z.object({
  images: z.array(galleryImageSchema),
  books: z.array(bookSummarySchema),
  stats: galleryStatsSchema,
  pagination: paginationInfoSchema,
});

export type ImageGalleryResponse = z.infer<typeof imageGalleryResponseSchema>;

// =============================================================================
// Video Gallery Schemas
// =============================================================================

/**
 * Query parameters for GET /api/settings/videos
 */
export const videoGalleryQuerySchema = z.object({
  /** Filter by specific book ID */
  bookId: uuidSchema.optional(),
  /** Maximum number of videos to return */
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Offset for pagination */
  offset: z.coerce.number().int().min(0).default(0),
  /** Filter by export type */
  exportType: z.enum(['moment-video', 'story-video', 'user-video']).optional(),
});

export type VideoGalleryQueryInput = z.infer<typeof videoGalleryQuerySchema>;

/**
 * Response schema for video metadata
 */
export const galleryVideoSchema = z.object({
  id: uuidSchema,
  bookId: uuidSchema.nullable(),
  bookTitle: z.string(),
  exportType: z.enum(['moment-video', 'story-video', 'user-video']),
  fileUrl: z.string(),
  createdAt: z.string(),
  fileSizeBytes: z.number().nullable(),
  metadata: z.object({
    name: z.string().optional(),
    durationSeconds: z.number().optional(),
    format: z.string().optional(),
    aspectRatio: z.string().optional(),
    scope: z.enum(['global', 'book']).optional(),
    sectionId: z.string().optional(),
    momentId: z.string().optional(),
  }).optional(),
});

export type GalleryVideo = z.infer<typeof galleryVideoSchema>;

/**
 * Book summary for video filter dropdown
 */
export const videoBookSummarySchema = z.object({
  id: uuidSchema,
  title: z.string(),
  videoCount: z.number(),
});

export type VideoBookSummary = z.infer<typeof videoBookSummarySchema>;

/**
 * Full video gallery response
 */
export const videoGalleryResponseSchema = z.object({
  videos: z.array(galleryVideoSchema),
  books: z.array(videoBookSummarySchema),
  stats: z.object({
    totalVideos: z.number(),
  }),
  pagination: paginationInfoSchema,
});

export type VideoGalleryResponse = z.infer<typeof videoGalleryResponseSchema>;

// =============================================================================
// Video Delete Schema
// =============================================================================

/**
 * Request schema for POST /api/media/video/delete
 */
export const deleteVideoSchema = z.object({
  /** The sys_jobs_export ID of the video */
  jobId: uuidSchema,
  /** Book IDs from which to remove timeline clips referencing this video */
  removeFromTimelines: z.array(uuidSchema).optional(),
});

export type DeleteVideoRequest = z.infer<typeof deleteVideoSchema>;

// =============================================================================
// Audio Gallery
// =============================================================================

/**
 * Query schema for GET /api/settings/audio
 */
export const audioGalleryQuerySchema = z.object({
  bookId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type AudioGalleryQueryInput = z.infer<typeof audioGalleryQuerySchema>;

/**
 * Response schema for gallery audio item
 */
export const galleryAudioSchema = z.object({
  id: uuidSchema,
  bookId: uuidSchema.nullable(),
  bookTitle: z.string(),
  fileUrl: z.string(),
  createdAt: z.string(),
  fileSizeBytes: z.number().nullable(),
  metadata: z.object({
    name: z.string().optional(),
    durationSeconds: z.number().optional(),
    format: z.string().optional(),
    scope: z.enum(['global', 'book']).optional(),
  }).optional(),
});

export type GalleryAudio = z.infer<typeof galleryAudioSchema>;

export const audioBookSummarySchema = z.object({
  id: uuidSchema,
  title: z.string(),
  audioCount: z.number(),
});

export type AudioBookSummary = z.infer<typeof audioBookSummarySchema>;

export const audioGalleryResponseSchema = z.object({
  audioFiles: z.array(galleryAudioSchema),
  books: z.array(audioBookSummarySchema),
  stats: z.object({
    totalAudio: z.number(),
  }),
  pagination: paginationInfoSchema,
});

export type AudioGalleryResponse = z.infer<typeof audioGalleryResponseSchema>;

// =============================================================================
// Audio Delete Schema
// =============================================================================

export const deleteAudioSchema = z.object({
  jobId: uuidSchema,
  removeFromTimelines: z.array(uuidSchema).optional(),
});

export type DeleteAudioRequest = z.infer<typeof deleteAudioSchema>;
