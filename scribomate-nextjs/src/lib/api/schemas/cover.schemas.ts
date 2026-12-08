/**
 * Zod Schemas for Cover Generation API Routes
 *
 * Provides type-safe request validation for cover concept and image endpoints.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { z } from 'zod';

// ============================================
// COVER CONCEPT REQUEST SCHEMA
// ============================================

/**
 * Schema for generating a cover concept via LLM.
 * The LLM analyzes book details and produces an optimized TTI prompt.
 */
export const generateCoverConceptRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
  bookLanguage: z.enum(['de', 'en']).optional(),
});

export type GenerateCoverConceptRequestBody = z.infer<typeof generateCoverConceptRequestSchema>;

// ============================================
// COVER IMAGE REQUEST SCHEMA
// ============================================

/**
 * Schema for generating a cover image via TTI.
 * Uses the cover prompt from GenerateCoverConceptUseCase.
 * Supports style references and character references (same pattern as thumbnail generation).
 */
export const generateCoverImageRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** TTI prompt for cover generation (from cover concept) */
  coverPrompt: z.string().min(10, 'Cover prompt must be at least 10 characters').max(2000, 'Cover prompt too long'),
  /** Aspect ratio for cover (16:10 for KDP, mapped to closest TTI ratio) */
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional().default('3:4'),
  /** Optional: TTI model name */
  ttiModel: z.string().optional(),
  /** Style reference IDs from thumbnail-style-references bucket (max 1) */
  styleReferenceIds: z.array(z.string()).max(1).optional(),
  /** Character/moment image references for visual consistency (max 2) */
  characterReferences: z.array(z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    storagePath: z.string(),
    type: z.enum(['character', 'moment']).optional(),
  })).max(2).optional(),
});

export type GenerateCoverImageRequestBody = z.infer<typeof generateCoverImageRequestSchema>;
