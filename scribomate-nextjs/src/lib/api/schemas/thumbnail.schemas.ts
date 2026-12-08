/**
 * Zod schemas for thumbnail text suggestion endpoints
 */
import { z } from 'zod';
import { uuidSchema } from './common.schema';
import { temperaturePresetSchema, reasoningEffortSchema } from './ai.schema';

/** Valid thumbnail mood IDs (must match ThumbnailMoodId type) */
const thumbnailMoodSchema = z.enum([
  'cheerful', 'adventurous', 'cozy', 'exciting', 'magical', 'dramatic', 'mysterious', 'funny',
]);

/**
 * Story-derived narrative context (TI01) consumed by title/subtitle UseCases.
 * Optional + nullable: callers without an extracted context still work.
 */
const thumbnailContextSchema = z.object({
  storyHook: z.string().max(200),
  keyDramaticMoment: z.string().max(200),
  emotionalArc: z.string().max(120),
  mainCharacterCore: z.string().max(160),
  extractedAt: z.string(),
}).optional().nullable();

/**
 * Schema for suggesting thumbnail title text
 */
export const suggestThumbnailTitleSchema = z.object({
  bookId: uuidSchema,
  bookTitle: z.string().min(1).max(200),
  genre: z.string().max(200).optional(),
  audience: z.string().max(200).optional(),
  targetAgeGroup: z.string().max(10).optional(),
  mood: thumbnailMoodSchema.optional(),
  plot: z.string().max(2000).optional(),
  seoTitle: z.string().max(200).optional(),
  seoTags: z.array(z.string()).max(30).optional(),
  bookLanguage: z.enum(['de', 'en']).optional(),
  model: z.string().optional(),
  temperaturePreset: temperaturePresetSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),
  thumbnailContext: thumbnailContextSchema,
  /** TTI prompt of the chosen illustration (Compose flow only) */
  selectedSceneDescription: z.string().max(500).optional(),
});

export type SuggestThumbnailTitleInput = z.infer<typeof suggestThumbnailTitleSchema>;

/**
 * Schema for suggesting thumbnail subtitle text
 */
export const suggestThumbnailSubtitleSchema = z.object({
  bookId: uuidSchema,
  bookTitle: z.string().min(1).max(200),
  genre: z.string().max(200).optional(),
  audience: z.string().max(200).optional(),
  targetAgeGroup: z.string().max(10).optional(),
  mood: thumbnailMoodSchema.optional(),
  thumbnailTitle: z.string().max(100).optional(),
  seoDescription: z.string().max(5000).optional(),
  seoTags: z.array(z.string()).max(30).optional(),
  bookLanguage: z.enum(['de', 'en']).optional(),
  model: z.string().optional(),
  temperaturePreset: temperaturePresetSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),
  thumbnailContext: thumbnailContextSchema,
});

export type SuggestThumbnailSubtitleInput = z.infer<typeof suggestThumbnailSubtitleSchema>;

/**
 * Schema for extracting thumbnail context (Curiosity Gap — TI01).
 *
 * Triggers analysis of the book's section content. Persists the resulting
 * `ThumbnailContext` to `book_data.book.thumbnailContext`. The route loads
 * the section text itself — the client only supplies `bookId`.
 */
export const extractThumbnailContextSchema = z.object({
  bookId: uuidSchema,
  model: z.string().optional(),
});

export type ExtractThumbnailContextInput = z.infer<typeof extractThumbnailContextSchema>;
