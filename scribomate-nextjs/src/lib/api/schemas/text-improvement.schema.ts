/**
 * Text Improvement API Schemas
 *
 * Zod validation schemas for text improvement endpoints (synonyms, etc.).
 */

import { z } from 'zod';
import { reasoningEffortSchema, temperaturePresetSchema } from './ai.schema';

export const synonymRequestSchema = z.object({
  text: z.string().min(1, 'text is required'),
  wordToReplace: z.string().min(1, 'wordToReplace is required'),
  context: z.string().optional(),
  model: z.string().min(1, 'model is required'),
  temperaturePreset: temperaturePresetSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),
});

export type SynonymRequestInput = z.infer<typeof synonymRequestSchema>;
