/**
 * Zod schemas for multi-voice audio generation endpoint.
 *
 * @since Multi-Voice TTS Feature (Story 3)
 */

import { z } from 'zod';

/**
 * Request schema for POST /api/exports/section-audio/multi-voice/initiate
 */
export const initiateMultiVoiceAudioSchema = z.object({
  bookId: z.string().uuid('Invalid book ID'),
  sectionId: z.string().uuid('Invalid section ID'),
});

export type InitiateMultiVoiceAudioInput = z.infer<typeof initiateMultiVoiceAudioSchema>;
