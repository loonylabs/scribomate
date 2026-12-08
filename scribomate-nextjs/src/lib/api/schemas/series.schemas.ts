/**
 * Series-related Zod Schemas
 *
 * Schemas for series and episode CRUD operations.
 *
 * @module lib/api/schemas/series
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { z } from 'zod';
import { uuidSchema } from './common.schema';

// =============================================================================
// Series Schemas
// =============================================================================

/** Schema for POST /api/series */
export const createSeriesSchema = z.object({
  /** World ID (required) */
  worldId: uuidSchema,

  /** Series title */
  title: z.string().min(1, 'Title is required').max(200, 'Title must be 200 characters or less'),

  /** Optional description */
  description: z.string().max(2000).optional(),

  /** Initial series data (optional) */
  seriesData: z.record(z.string(), z.unknown()).optional(),
});

export type CreateSeriesInput = z.infer<typeof createSeriesSchema>;

/** Schema for PUT /api/series/[seriesId] */
export const updateSeriesSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(['draft', 'active']).optional(),
  seriesData: z.record(z.string(), z.unknown()).optional(),
  displayOrder: z.number().int().min(0).optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

export type UpdateSeriesInput = z.infer<typeof updateSeriesSchema>;

// =============================================================================
// Episode Schemas
// =============================================================================

/** Schema for POST /api/series/[seriesId]/episodes */
export const createEpisodeSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200),
  description: z.string().max(2000).optional(),
  episodeNumber: z.number().int().min(1).optional(),
  bookId: z.string().uuid().optional(),
});

export type CreateEpisodeInput = z.infer<typeof createEpisodeSchema>;

/** Schema for PUT /api/series/[seriesId]/episodes/[episodeId] */
export const updateEpisodeSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  episodeNumber: z.number().int().min(1).optional(),
  status: z.enum(['idea', 'in_progress', 'completed']).optional(),
  bookId: uuidSchema.nullable().optional(),
  whiteboardSessionId: uuidSchema.nullable().optional(),
  displayOrder: z.number().int().min(0).optional(),
  /** Episode-specific JSONB data (merged with existing) */
  episodeData: z.record(z.string(), z.unknown()).optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

export type UpdateEpisodeInput = z.infer<typeof updateEpisodeSchema>;
