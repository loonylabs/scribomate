/**
 * Translation Zod Schemas
 *
 * Validation schemas for translation API routes.
 *
 * @since Translation Foundation (TR01)
 */

import { z } from 'zod';
import { canonicalTtsModel } from '@/lib/voice/constants';

export const translateSectionRequestSchema = z.object({
  sectionId: z.string().uuid(),
  bookId: z.string().uuid(),
  sourceLocale: z.string().min(2).max(5),
  targetLocale: z.string().min(2).max(5),
  sourceText: z.string().min(1, 'Source text cannot be empty'),
  sourceName: z.string().min(1, 'Source name cannot be empty'),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
}).refine(
  (data) => data.sourceLocale !== data.targetLocale,
  { message: 'Target locale must differ from source locale' }
);

export type TranslateSectionRequestBody = z.infer<typeof translateSectionRequestSchema>;

/**
 * Update a section's translation (edit after AI generation).
 */
export const updateTranslationRequestSchema = z.object({
  sectionId: z.string().uuid(),
  bookId: z.string().uuid(),
  targetLocale: z.string().min(2).max(5),
  translatedName: z.string().min(1, 'Translated name cannot be empty'),
  translatedContent: z.string().min(1, 'Translated content cannot be empty'),
});

export type UpdateTranslationRequestBody = z.infer<typeof updateTranslationRequestSchema>;

/**
 * Batch TTS generation for translated sections (ExportJobOrchestrator).
 */
export const initiateTranslatedSectionAudioRequestSchema = z.object({
  bookId: z.string().uuid(),
  targetLocale: z.string().min(2).max(5),
  ttsModel: z.string().min(1, 'TTS model is required').transform(canonicalTtsModel),
  ttsVoice: z.string().min(1, 'TTS voice is required'),
  sectionId: z.string().uuid(),
});

export type InitiateTranslatedSectionAudioRequestBody = z.infer<typeof initiateTranslatedSectionAudioRequestSchema>;

/**
 * Translate book title to a target locale.
 */
export const translateBookTitleRequestSchema = z.object({
  bookId: z.string().uuid(),
  sourceLocale: z.string().min(2).max(5),
  targetLocale: z.string().min(2).max(5),
  sourceTitle: z.string().min(1, 'Source title cannot be empty'),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
}).refine(
  (data) => data.sourceLocale !== data.targetLocale,
  { message: 'Target locale must differ from source locale' }
);

export type TranslateBookTitleRequestBody = z.infer<typeof translateBookTitleRequestSchema>;
