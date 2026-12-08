/**
 * Zod schemas for voice timeline API endpoints.
 */

import { z } from 'zod';

/** Schema for POST /api/exports/voice-timeline/initiate */
export const initiateVoiceTimelineSchema = z.object({
  bookId: z.string().uuid('Invalid book ID format'),
  sectionId: z.string().uuid('Invalid section ID format'),
});

/** Schema for POST /api/exports/voice-timeline/finalize */
export const finalizeVoiceTimelineSchema = z.object({
  bookId: z.string().uuid('Invalid book ID format'),
  sectionId: z.string().uuid('Invalid section ID format'),
  /** Optional timeline segment overrides (from user edits in the UI) */
  timelineSegments: z.array(z.object({
    id: z.string().uuid(),
    voiceKey: z.string().min(1),
    sourceStart: z.number().min(0),
    sourceEnd: z.number().min(0),
    timelineStart: z.number().min(0),
    playbackRate: z.number().min(0.25).max(4),
    originalSegmentId: z.string().uuid(),
    colorIndex: z.number().int().min(0),
  })).optional(),
});

export type InitiateVoiceTimelineInput = z.infer<typeof initiateVoiceTimelineSchema>;
export type FinalizeVoiceTimelineInput = z.infer<typeof finalizeVoiceTimelineSchema>;
