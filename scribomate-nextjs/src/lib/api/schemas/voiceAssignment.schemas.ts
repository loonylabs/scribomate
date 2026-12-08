/**
 * Zod schemas for voice assignment API endpoints.
 */

import { z } from 'zod';

export const voiceSegmentSchema = z.object({
  id: z.string().uuid(),
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().min(1),
  text: z.string().min(1),
  modelName: z.string().min(1),
  voiceId: z.string().min(1),
  colorIndex: z.number().int().min(0),
});

// ============================================================================
// Audio Timeline Schemas
// ============================================================================

const wordTimestampSchema = z.object({
  word: z.string(),
  start: z.number().min(0),
  end: z.number().min(0),
});

const voiceAudioSchema = z.object({
  voiceKey: z.string().min(1),
  modelName: z.string().min(1),
  voiceId: z.string().min(1),
  audioUrl: z.string().url(),
  audioDuration: z.number().positive(),
  wordTimestamps: z.array(wordTimestampSchema),
});

export const audioTimelineSegmentSchema = z.object({
  id: z.string().uuid(),
  voiceKey: z.string().min(1),
  sourceStart: z.number().min(0),
  sourceEnd: z.number().min(0),
  timelineStart: z.number().min(0),
  playbackRate: z.number().min(0.25).max(4),
  originalSegmentId: z.string().uuid(),
  colorIndex: z.number().int().min(0),
});

export const audioTimelineDataSchema = z.object({
  voiceAudios: z.array(voiceAudioSchema),
  timelineSegments: z.array(audioTimelineSegmentSchema),
  createdAt: z.string().datetime(),
  contentHash: z.string().min(1),
});

// ============================================================================
// Voice Assignment Data Schema
// ============================================================================

export const voiceAssignmentDataSchema = z.object({
  segments: z.array(voiceSegmentSchema),
  contentHash: z.string().min(1),
  updatedAt: z.string().datetime(),
  audioTimeline: audioTimelineDataSchema.optional(),
});

export type VoiceAssignmentDataInput = z.infer<typeof voiceAssignmentDataSchema>;
