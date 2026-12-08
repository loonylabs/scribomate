/**
 * Audio Master Zod Schemas
 *
 * Validation for `POST /api/exports/audio-master/initiate`.
 *
 * @since AM02 (Audio Mastering Job Integration)
 */

import { z } from 'zod';

/**
 * Mastering profile (matches `MasteringProfile` from
 * `@/lib/services/audio-mastering`). The route resolves a default via
 * `defaultProfileForSource(ttsAudio.source)` when omitted.
 */
export const masteringProfileSchema = z.enum(['tts-narration', 'tts-dialog', 'user-upload']);
export type MasteringProfileInput = z.infer<typeof masteringProfileSchema>;

/**
 * Body schema for audio-master initiate.
 */
export const audioMasterInitiateRequestSchema = z.object({
  bookId: z.string().uuid('Invalid book ID format'),
  sectionId: z.string().uuid('Invalid section ID format'),
  /** Locale of the section translation that should be mastered (e.g. 'de', 'en'). */
  locale: z.string().min(2).max(10),
  /** Optional profile override. Default chosen from `ttsAudio.source` server-side. */
  profile: masteringProfileSchema.optional(),
});

export type AudioMasterInitiateRequest = z.infer<typeof audioMasterInitiateRequestSchema>;
