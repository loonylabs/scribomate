/**
 * Zod schema for Book Summary generation endpoint
 */
import { z } from 'zod';
import { uuidSchema, nonEmptyString } from './common.schema';

export const generateBookSummarySchema = z.object({
  bookId: uuidSchema,
  episodeId: uuidSchema.optional(),
  model: nonEmptyString,
});

export type GenerateBookSummaryInput = z.infer<typeof generateBookSummarySchema>;
