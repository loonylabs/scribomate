/**
 * Zod Schemas for Karaoke Timestamp API Routes
 *
 * @since Karaoke Subtitles Feature v1.0
 */

import { z } from 'zod';

/**
 * Schema for initiating karaoke timestamp extraction.
 * Client sends sections with audio URLs for Whisper STT processing.
 */
export const initiateKaraokeTimestampsRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sections: z
    .array(
      z.object({
        sectionId: z.string().uuid('Valid section ID is required'),
        audioUrl: z.string().min(1, 'Audio URL is required'),
        language: z.enum(['de', 'en']),
        /** Original section text for forced alignment (use real text, not STT output) */
        sectionText: z.string().min(1, 'Section text is required for alignment'),
      })
    )
    .min(1, 'At least one section is required'),
});

export type InitiateKaraokeTimestampsRequestBody = z.infer<typeof initiateKaraokeTimestampsRequestSchema>;
