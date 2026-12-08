/**
 * Compression API Schemas
 *
 * Zod validation schemas for entity compression endpoint.
 */

import { z } from 'zod';
import { reasoningEffortSchema, temperaturePresetSchema } from './ai.schema';

export const compressEntityRequestSchema = z.object({
  entityType: z.string().min(1, 'entityType is required'),
  entityData: z.unknown().refine((val) => val !== undefined && val !== null, 'entityData is required'),
  compressionLevel: z.enum(['low', 'mid', 'high']),
  model: z.string().min(1, 'model is required'),
  temperaturePreset: temperaturePresetSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),
  bookLanguage: z.enum(['de', 'en']).optional(),
  scribomateBookData: z.object({
    book: z.object({ id: z.string().optional() }).optional(),
    bookId: z.string().optional(),
  }).optional(),
});

export type CompressEntityRequestInput = z.infer<typeof compressEntityRequestSchema>;
