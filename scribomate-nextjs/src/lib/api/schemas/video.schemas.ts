/**
 * Zod Schemas for Video API Routes
 *
 * Provides type-safe request validation for TTV video endpoints.
 * Follows the same pattern as illustration.schemas.ts.
 */

import { z } from 'zod';

// ============================================
// SHARED SUB-SCHEMAS
// ============================================

/**
 * Character with visual description for video prompt generation
 */
const characterForVideoPromptSchema = z.object({
  name: z.string().min(1, 'Character name is required'),
  visualDescription: z.string().min(1, 'Visual description is required'),
});

/**
 * Veo model enum - available video generation models
 */
const veoModelSchema = z.enum([
  'veo-2.0-generate-001',       // Stable Veo 2
  'veo-3.0-fast-generate-001',  // Veo 3 Fast (recommended)
  'veo-3.0-generate-001',       // Veo 3 with audio
  'veo-3.1-generate-001',       // Veo 3.1 with 4K
  'veo-3.1-fast-generate-001',  // Veo 3.1 Fast
]);

/**
 * Video duration (4-8 seconds)
 */
const videoDurationSchema = z.number().min(4).max(8);

/**
 * Video aspect ratio
 */
const videoAspectRatioSchema = z.enum(['16:9', '9:16', '1:1']);

// ============================================
// GENERATE MOMENT VIDEO PROMPT REQUEST SCHEMA
// ============================================

/**
 * Schema for generating optimized moment video prompts.
 * Transforms extracted moment data into cinematic TTV prompts.
 */
export const generateMomentVideoPromptRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** The moment description from ExtractSectionMomentsUseCase */
  momentDescription: z.string().min(1, 'Moment description is required'),
  /** Key visual elements (optional) */
  visualElements: z.array(z.string()).optional(),
  /** Mood/atmosphere (optional) */
  mood: z.string().optional(),
  /** Characters with their visual descriptions */
  characters: z.array(characterForVideoPromptSchema),
  /** Story title for context (optional) */
  storyTitle: z.string().optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type GenerateMomentVideoPromptRequestBody = z.infer<typeof generateMomentVideoPromptRequestSchema>;

// ============================================
// INITIATE MOMENT VIDEO REQUEST SCHEMA
// ============================================

/**
 * Schema for initiating video generation for a moment.
 */
export const initiateMomentVideoRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sectionId: z.string().uuid('Valid section ID is required'),
  momentId: z.string().uuid('Valid moment ID is required'),
  /** Optimized video prompt */
  prompt: z.string().min(1, 'Video prompt is required'),
  /** Veo model to use */
  model: veoModelSchema.optional(),
  /** Video duration in seconds (4-8) */
  duration: videoDurationSchema.optional(),
  /** Aspect ratio */
  aspectRatio: videoAspectRatioSchema.optional(),
  /** Reference image storage path (moment image to animate) */
  referenceImagePath: z.string().optional(),
  /** Whether to generate audio */
  generateAudio: z.boolean().optional(),
  /** Dry mode for debugging */
  dry: z.boolean().optional(),
});

export type InitiateMomentVideoRequestBody = z.infer<typeof initiateMomentVideoRequestSchema>;

// ============================================
// MOMENT VIDEO HISTORY PARAMS SCHEMA
// ============================================

/**
 * Schema for book ID route parameter
 */
export const momentVideoHistoryParamsSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
});

export type MomentVideoHistoryParams = z.infer<typeof momentVideoHistoryParamsSchema>;

// ============================================
// INITIATE STORY VIDEO EXPORT REQUEST SCHEMA
// ============================================

/**
 * MediaRef schema — source-of-truth reference for server-render asset URLs.
 * Mirrors `MediaRef` in `@/lib/storage/mediaRef.types`.
 */
const mediaRefSchema = z.object({
  kind: z.literal('gdrive'),
  fileId: z.string().min(1),
  cachePolicy: z.enum(['immutable-long', 'mutable-short', 'no-cache']),
}).passthrough();

/**
 * Scene item — loose validation with passthrough for animation/video settings.
 * Full type safety is enforced on the client via StoryScene / SceneItem types.
 */
const sceneItemSchema = z.object({
  url: z.string(),
  mediaRef: mediaRefSchema.optional(),
  momentId: z.string(),
  startFraction: z.number(),
  endFraction: z.number(),
}).passthrough();

/**
 * SFX track schema — global audio clips not tied to scenes.
 */
const fadeConfigSchema = z.object({
  duration: z.number().min(0).max(30),
}).optional();

const sfxTrackSchema = z.object({
  type: z.literal('sfx'),
  url: z.string(),
  category: z.string(),
  startTime: z.number(),
  endTime: z.number(),
  duration: z.number().positive(),
  volume: z.number().min(0).max(1),
  playbackRate: z.number().min(0.5).max(2).default(1),
  // sourceOffset: must be passed through for the server render so trim from
  // the left handle (and the right half of a split clip) keeps its in-source
  // offset. Without this Zod silently strips it → server renders at offset 0.
  sourceOffset: z.number().optional(),
  // mediaRef: needed when `url` is a session-scoped blob: URL (user uploads).
  // Server uses this to build a signed internal-proxy URL it can fetch.
  mediaRef: mediaRefSchema.optional(),
  fadeIn: fadeConfigSchema,
  fadeOut: fadeConfigSchema,
});

/**
 * Music track schema — global background music clips not tied to scenes.
 */
const musicTrackSchema = z.object({
  type: z.literal('music'),
  url: z.string(),
  category: z.string(),
  startTime: z.number(),
  endTime: z.number(),
  duration: z.number().positive(),
  volume: z.number().min(0).max(1),
  playbackRate: z.number().min(0.5).max(2).default(1),
  sourceOffset: z.number().optional(),
  mediaRef: mediaRefSchema.optional(),
  fadeIn: fadeConfigSchema,
  fadeOut: fadeConfigSchema,
});

/**
 * A single scene sent to the server for rendering.
 * Must match the StoryScene type from remotion/types.ts.
 */
const storySceneSchema = z.object({
  id: z.string(),
  imageUrl: z.string(),
  imageMediaRef: mediaRefSchema.optional(),
  audioUrl: z.string(),
  audioMediaRef: mediaRefSchema.optional(),
  text: z.string(),
  durationInSeconds: z.number().positive(),
  images: z.array(sceneItemSchema).optional(),
  items: z.array(sceneItemSchema).optional(),
});

/**
 * Overlay image track schema — transparent image overlays (stickers, glitter, frames).
 */
const overlayTrackSchema = z.object({
  type: z.literal('overlay'),
  url: z.string(),
  category: z.string(),
  startTime: z.number(),
  endTime: z.number(),
  duration: z.number().positive(),
  positionX: z.number().min(0).max(1),
  positionY: z.number().min(0).max(1),
  scale: z.number().min(0.1).max(3),
  opacity: z.number().min(0).max(1),
  animation: z.object({
    startPosition: z.object({ x: z.number(), y: z.number() }),
    startScale: z.number(),
    endPosition: z.object({ x: z.number(), y: z.number() }),
    endScale: z.number(),
    preset: z.string(),
    easing: z.string(),
    entryTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
    exitTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
    emphasis: z.object({ type: z.string(), intensity: z.number(), speed: z.number() }).optional(),
  }).optional(),
});

/**
 * Text overlay track schema — styled text overlays (titles, intros, captions).
 */
const textOverlayTrackSchema = z.object({
  type: z.literal('text-overlay'),
  text: z.string().min(1),
  startTime: z.number(),
  endTime: z.number(),
  duration: z.number().positive(),
  fontFamily: z.string(),
  fontSize: z.number().positive(),
  fontWeight: z.enum(['normal', 'bold']),
  fontStyle: z.enum(['normal', 'italic']),
  textAlign: z.enum(['left', 'center', 'right']),
  lineHeight: z.number().positive(),
  letterSpacing: z.number(),
  textColor: z.string(),
  backgroundColor: z.string(),
  backgroundEnabled: z.boolean(),
  backgroundPadding: z.number().min(0),
  backgroundBorderRadius: z.number().min(0),
  textShadowEnabled: z.boolean(),
  textShadowColor: z.string(),
  textShadowBlur: z.number().min(0),
  textShadowOffsetX: z.number(),
  textShadowOffsetY: z.number(),
  positionX: z.number().min(0).max(1),
  positionY: z.number().min(0).max(1),
  scale: z.number().min(0.1).max(3),
  opacity: z.number().min(0).max(1),
  entryTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
  exitTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
});

/**
 * Section audio track schema — section audio with absolute timeline positioning.
 */
const sectionAudioTrackSchema = z.object({
  sectionId: z.string(),
  audioUrl: z.string(),
  audioMediaRef: mediaRefSchema.optional(),
  segments: z.array(z.object({
    id: z.string(),
    sourceStart: z.number(),
    sourceEnd: z.number(),
    timelineStart: z.number(),
    timelineEnd: z.number(),
    playbackRate: z.number().min(0.5).max(2).default(1),
    volume: z.number().min(0).max(1).default(1).optional(),
    fadeIn: fadeConfigSchema,
    fadeOut: fadeConfigSchema,
  })),
});

/**
 * Schema for initiating a full story video export via Remotion server-side rendering.
 * The client sends the exact scenes + settings that the preview Player uses,
 * guaranteeing 1:1 parity between preview and exported video.
 */
export const initiateStoryVideoRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** Scenes array — same object the Remotion Player receives as inputProps */
  scenes: storySceneSchema.array().min(1, 'At least one scene is required'),
  /** Video format — determines composition ID and resolution */
  format: z.enum(['16:9', '9:16']),
  /** Total duration in frames — must match what the Player uses (overrides Root.tsx default) */
  totalDurationFrames: z.number().int().positive(),
  /** Global SFX tracks (optional) */
  sfxTracks: sfxTrackSchema.array().optional(),
  /** Global background music tracks (optional) */
  musicTracks: musicTrackSchema.array().optional(),
  /** Global overlay image tracks (optional) */
  overlayTracks: overlayTrackSchema.array().optional(),
  /** Global text overlay tracks (optional) */
  textOverlayTracks: textOverlayTrackSchema.array().optional(),
  /** Section audio tracks — audio rendered globally with absolute timeline positions */
  sectionAudioTracks: sectionAudioTrackSchema.array().optional(),
  /** Watermark config — passed through as-is, full type safety enforced on client */
  watermark: z.object({
    enabled: z.boolean(),
    mode: z.enum(['text', 'logo']),
    startOffsetSeconds: z.number(),
    endOffsetSeconds: z.number(),
    position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
    offsetX: z.number(),
    offsetY: z.number(),
  }).passthrough().optional(),
  /** Karaoke config — passed through as-is, full type safety enforced on client */
  karaokeConfig: z.object({
    enabled: z.boolean(),
    highlightColor: z.string(),
    textColor: z.string(),
    // sectionTimestamps is optional — server loads from cnt_book_sections on-the-fly (KAR02)
    sectionTimestamps: z.record(z.string(), z.array(z.object({
      word: z.string(),
      start: z.number(),
      end: z.number(),
    }))).optional(),
  }).passthrough().optional(),
  /** Export language — locale code (e.g. 'en'). If omitted, uses native language. */
  language: z.string().optional(),
});

export type InitiateStoryVideoRequestBody = z.infer<typeof initiateStoryVideoRequestSchema>;

// ============================================
// INITIATE STORY VIDEO TEASER REQUEST SCHEMA
// ============================================

/**
 * Schema for initiating a teaser video export.
 * Identical to the full story video schema but with an additional time range
 * (teaserStartSeconds, teaserEndSeconds) and per-clip fade durations.
 *
 * Validation rules:
 * - teaserStartSeconds >= 0
 * - teaserEndSeconds > teaserStartSeconds
 * - fadeInSeconds in [0, 3], fadeOutSeconds in [0, 3]
 * - duration >= fadeInSeconds + fadeOutSeconds (minimum headroom for fades)
 */
export const initiateStoryVideoTeaserRequestSchema = initiateStoryVideoRequestSchema.extend({
  /** Teaser start time in seconds (e.g. 1.657). Must be >= 0. */
  teaserStartSeconds: z.number().min(0, 'Start time must be >= 0'),
  /** Teaser end time in seconds (e.g. 5.234). Must be > teaserStartSeconds. */
  teaserEndSeconds: z.number().positive('End time must be > 0'),
  /** Fade-in duration in seconds (0 = no fade-in). Range: [0, 3]. */
  fadeInSeconds: z.number().min(0).max(3),
  /** Fade-out duration in seconds (0 = no fade-out). Range: [0, 3]. */
  fadeOutSeconds: z.number().min(0).max(3),
}).refine(
  (data) => data.teaserEndSeconds > data.teaserStartSeconds,
  { message: 'End time must be after start time', path: ['teaserEndSeconds'] }
).refine(
  (data) => {
    const minDuration = data.fadeInSeconds + data.fadeOutSeconds;
    return (data.teaserEndSeconds - data.teaserStartSeconds) >= Math.max(minDuration, 0.5);
  },
  { message: 'Teaser is too short for the selected fade durations', path: ['teaserEndSeconds'] }
);

export type InitiateStoryVideoTeaserRequestBody = z.infer<typeof initiateStoryVideoTeaserRequestSchema>;
