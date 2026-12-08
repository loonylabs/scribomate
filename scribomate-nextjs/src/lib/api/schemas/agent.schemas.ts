/**
 * Zod Validation Schemas for Agent Pipeline
 *
 * Validates structured JSON output from LLM calls (e.g., Video Director).
 *
 * @since AI Agent v1.0 (Story 4: Video Director)
 */

import { z } from 'zod';

// =============================================================================
// Video Director Output Schema
// =============================================================================

const videoAnimationTypeSchema = z.enum([
  'ken-burns', 'static', 'zoom-in', 'zoom-out',
  'pan-left', 'pan-right', 'pan-up', 'pan-down',
]);

const videoTransitionTypeSchema = z.enum([
  'none', 'crossfade', 'fade-to-black', 'dip-to-white',
  'dissolve', 'iris-in', 'iris-out', 'wipe-right', 'wipe-left', 'blur',
]);

const transitionSchema = z.object({
  type: videoTransitionTypeSchema,
  durationSeconds: z.number().min(0).max(2.0),
});

const clipDecisionSchema = z.object({
  animation: videoAnimationTypeSchema,
  animationSpeed: z.enum(['slow', 'medium', 'fast']),
  durationSeconds: z.number().min(2.5).max(8.0),
  entryTransition: transitionSchema,
  exitTransition: transitionSchema,
});

const animationVariantSchema = z.object({
  needed: z.boolean(),
  startPrompt: z.string(),
  endPrompt: z.string(),
  numberOfImages: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  reasoning: z.string(),
}).nullable();

const momentDecisionSchema = z.object({
  momentId: z.string(),
  sectionId: z.string(),
  clip: clipDecisionSchema,
  animationVariant: animationVariantSchema,
  reasoning: z.string(),
});

const musicMoodSchema = z.object({
  sectionId: z.string(),
  mood: z.string(),
  intensity: z.enum(['low', 'medium', 'high']),
});

export const videoDirectorOutputSchema = z.object({
  moments: z.array(momentDecisionSchema),
  musicMoods: z.array(musicMoodSchema),
  pacingNotes: z.string(),
});

export type VideoDirectorOutputSchema = z.infer<typeof videoDirectorOutputSchema>;

// =============================================================================
// Scene Mapper Output Schema
// =============================================================================

const sceneMapperMappingSchema = z.object({
  momentId: z.string(),
  sectionId: z.string(),
  sentenceIndices: z.array(z.number().int().min(0)),
  speechStartSeconds: z.number().min(0),
  speechEndSeconds: z.number().min(0),
  reasoning: z.string(),
});

export const sceneMapperOutputSchema = z.object({
  mappings: z.array(sceneMapperMappingSchema),
});

export type SceneMapperOutputSchema = z.infer<typeof sceneMapperOutputSchema>;

// =============================================================================
// Animation Director Output Schema
// =============================================================================

const animationDirectorMomentSchema = z.object({
  momentId: z.string(),
  sectionId: z.string(),
  animation: videoAnimationTypeSchema,
  animationSpeed: z.enum(['slow', 'medium', 'fast']),
  entryTransition: transitionSchema,
  exitTransition: transitionSchema,
  reasoning: z.string(),
});

export const animationDirectorOutputSchema = z.object({
  moments: z.array(animationDirectorMomentSchema),
});

export type AnimationDirectorOutputSchema = z.infer<typeof animationDirectorOutputSchema>;

// =============================================================================
// Agent API Request Schemas (Story 6)
// =============================================================================

/**
 * Request body for POST /api/agent/create-book
 */
export const createAgentBookRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  concept: z.string().min(10, 'Concept must be at least 10 characters').max(2000, 'Concept must be at most 2000 characters'),
  mode: z.enum(['book-creator', 'whiteboard-story']).default('whiteboard-story'),
  options: z.object({
    momentDensity: z.enum(['few', 'standard', 'many', 'maximum']).optional(),
    enableAnimationVariants: z.boolean().optional(),
    enableKaraoke: z.boolean().optional(),
    videoFormat: z.enum(['16:9', '9:16']).optional(),
    contentModel: z.string().optional(),
    qualityModel: z.string().optional(),
    directorModel: z.string().optional(),
    // Whiteboard-story mode specific:
    conversationRounds: z.number().min(2).max(20).optional(),
    targetReadinessScore: z.number().min(50).max(90).optional(),
    sectionCount: z.number().int().min(1).max(20).optional(),
    sectionDensity: z.enum(['nano', 'micro', 'minimal', 'compact', 'standard', 'detailed', 'rich']).optional(),
    dialogDensity: z.number().min(0).max(100).optional(),
  }).optional(),
});

export type CreateAgentBookRequest = z.infer<typeof createAgentBookRequestSchema>;

// =============================================================================
// Export Studio Pipeline Request Schema
// =============================================================================

/**
 * Request body for POST /api/agent/export-studio
 */
export const exportStudioPipelineRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  options: z.object({
    momentDensity: z.enum(['few', 'standard', 'many', 'maximum']).optional(),
    contentModel: z.string().optional(),
    qualityModel: z.string().optional(),
    ttsModel: z.string().optional(),
    ttsVoice: z.string().optional(),
  }).optional(),
});

export type ExportStudioPipelineRequest = z.infer<typeof exportStudioPipelineRequestSchema>;

// =============================================================================
// Timeline Pipeline Request Schema
// =============================================================================

/**
 * Request body for POST /api/agent/timeline
 */
export const timelinePipelineRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  options: z.object({
    enableAnimationVariants: z.boolean().optional(),
    enableKaraoke: z.boolean().optional(),
    videoFormat: z.enum(['16:9', '9:16']).optional(),
    contentModel: z.string().optional(),
    directorModel: z.string().optional(),
  }).optional(),
});

export type TimelinePipelineRequest = z.infer<typeof timelinePipelineRequestSchema>;

// =============================================================================
// Book Pipeline Request Schema
// =============================================================================

/**
 * Request body for POST /api/agent/book-pipeline
 */
const useCaseOverrideSchema = z.object({
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export const bookPipelineRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  // story-only mode uses existing session conversation — concept is not required
  concept: z.string().max(10000).default(''),
  options: z.object({
    /** Which phases to run. 'full' = all, 'dialog-only' = no concept/sections, 'story-only' = no conversation, 'sections-only' = sections only (retry path; assumes concept already exists in book_data) */
    pipelineMode: z.enum(['full', 'dialog-only', 'story-only', 'sections-only']).optional(),
    /**
     * Execution profile. `standard` is the normal Whiteboard path.
     * `mira` is used by Mira Cards — it pins Brainstorming to flash-lite,
     * Concept + Sections to flash, disables reasoning, and shortens
     * sectionDensity. See `src/lib/services/agent/profiles/mira.profile.ts`.
     */
    profile: z.enum(['standard', 'mira']).optional(),
    conversationRounds: z.number().min(2).max(20).optional(),
    targetReadinessScore: z.number().min(50).max(90).optional(),
    sectionCount: z.number().int().min(1).max(20).optional(),
    sectionDensity: z.enum(['nano', 'micro', 'minimal', 'compact', 'standard', 'detailed', 'rich']).optional(),
    dialogDensity: z.number().min(0).max(100).optional(),
    contentModel: z.string().optional(),
    useCaseOverrides: z.record(z.string(), useCaseOverrideSchema).optional(),
  }).optional(),
});

export type BookPipelineRequest = z.infer<typeof bookPipelineRequestSchema>;
