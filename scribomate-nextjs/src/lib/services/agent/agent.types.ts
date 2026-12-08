/**
 * Agent Pipeline Types
 *
 * Central type definitions for the Whiteboard Auto-Pilot pipeline.
 *
 * @since AI Agent v1.0 (Story 1: Agent Foundation)
 * @modified R42-Closure-Sweep (R101-Delete) — BookCreator-AP, Export-Studio-AP,
 *   Timeline-AP and the agent-creator-page were deleted. Only the
 *   Whiteboard-Auto-Pilot survives, running under
 *   `WhiteboardAgentPipelineOrchestrator`.
 */

import type { TemperaturePreset, ReasoningEffort } from '@/shared/types/model-config.types';
import type { PipelineExecutionHelpers } from '@/lib/services/jobs/types';
import type { BookType } from '@/shared/config/book-types.config';

// ============================================
// PIPELINE PHASES
// ============================================

/**
 * Whiteboard-Auto-Pilot pipeline phases in execution order.
 * 'init' creates the book, 'done' marks completion.
 */
export const AGENT_PHASES = [
  'init',
  'story',
  'section-writing',
  'done',
] as const;

export type AgentPhase = (typeof AGENT_PHASES)[number];

/** Pipeline type — only Whiteboard-AP survives */
export type AgentPipelineType = 'whiteboard';

// ============================================
// PIPELINE STATE
// ============================================

/**
 * Per-item progress within a sub-phase (e.g., "3/7 images generated").
 * Stored in job metadata alongside subPhase for frontend display.
 */
export interface SubPhaseProgress {
  current: number;
  total: number;
}

/**
 * Pipeline state tracked throughout execution.
 * Updated after each phase and persisted in job metadata.
 */
export interface AgentPipelineState {
  /** Current phase */
  currentPhase: AgentPhase;
  /** Sub-phase within the current phase (for granular progress reporting) */
  subPhase?: string;
  /** Per-item progress within the current sub-phase (e.g., 3/7 images generated) */
  subPhaseProgress?: SubPhaseProgress;
  /** Job ID in sys_jobs_export */
  jobId: string;
  /** Book ID (created during 'init' phase) */
  bookId?: string;
  /** User ID */
  userId: string;
  /** Phase-level results (accumulated) */
  phaseResults: Partial<Record<AgentPhase, AgentPhaseResult>>;
  /** When the pipeline started */
  startedAt: string;
  /** Non-fatal warnings encountered */
  warnings: string[];
  /**
   * R42 / lj09 — phase handlers route LLM calls through `runAgentLLMCall`
   * → `helpers.spawnLLMJob` (each call becomes a `sys_jobs_llm` child of
   * the parent `sys_jobs_pipeline`). Injected by
   * `WhiteboardAgentPipelineOrchestrator.executePipeline`.
   *
   * Always present after the R42-Closure-Sweep (legacy non-pipeline path
   * was deleted along with BookCreator-AP / Export-Studio-AP / Timeline-AP).
   */
  pipelineHelpers?: PipelineExecutionHelpers;
  /** R42 / lj09 — pipelineId of the parent sys_jobs_pipeline row */
  pipelineId?: string;
}

/**
 * Result of a single phase execution.
 */
export interface AgentPhaseResult {
  phase: AgentPhase;
  status: 'success' | 'partial' | 'skipped' | 'error';
  durationMs: number;
  /** Phase-specific output data */
  output?: Record<string, unknown>;
  /** Error message if status is 'error' */
  error?: string;
  /** Number of retry attempts used */
  retryAttempts?: number;
}

// ============================================
// PER-USECASE OVERRIDES
// ============================================

/**
 * Per-usecase override for model, temperature, and reasoning effort.
 * Used in the whiteboard auto-pilot to allow different models per pipeline step.
 */
export interface UseCaseOverride {
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
}

// ============================================
// AGENT CONFIGURATION
// ============================================

/**
 * Agent configuration — controls all pipeline behavior.
 * Passed at pipeline start, immutable during execution.
 */
export interface AgentConfig {
  /** High-level concept/idea for the book */
  concept: string;
  /** Book language */
  language: 'de' | 'en';
  /** Book type — single source: src/shared/config/book-types.config.ts */
  bookType: BookType;

  /** Pipeline mode: 'book-creator' (full wizard) or 'whiteboard-story' (conversational) */
  mode: 'book-creator' | 'whiteboard-story';

  /**
   * Which phases to execute in the book pipeline.
   * - 'full' (default): init → story (conversation + concept) → section-writing
   * - 'dialog-only': init → story (conversation only, no concept extraction)
   * - 'story-only': init → story (concept from existing session, no conversation) → section-writing
   * - 'sections-only': init → section-writing (assumes existing concept in book_data; used for retrying failed pipelines)
   */
  pipelineMode?: 'full' | 'dialog-only' | 'story-only' | 'sections-only';

  /** Max retry attempts per step (default: 3) */
  maxRetries: number;

  /** Optional override: model for content generation. Falls back to per-UseCase default from usecase.config.ts */
  contentModel?: string;
  /** Optional override: model for quality gates. Falls back to per-UseCase default from usecase.config.ts */
  qualityModel?: string;
  /** Optional override: model for video director decisions. Falls back to per-UseCase default from usecase.config.ts */
  directorModel?: string;

  /** Per-usecase overrides for model, temperature, and reasoning effort */
  useCaseOverrides?: Partial<Record<string, UseCaseOverride>>;

  /** Moment density preset per section (default: 'maximum') */
  momentDensity: 'few' | 'standard' | 'many' | 'maximum';
  /** Whether to generate animation variants (default: true) */
  enableAnimationVariants: boolean;
  /** Video format (default: '16:9') */
  videoFormat: '16:9' | '9:16';
  /** Whether to generate karaoke subtitles (default: true) */
  enableKaraoke: boolean;

  /** Optional TTS model override (default: 'google/tts-neural2') */
  ttsModel?: string;
  /** Optional TTS voice override (default: language-specific Neural2 voice) */
  ttsVoice?: string;

  // --- Whiteboard-story mode specific ---

  /** Target age group for children's books (e.g. '2-3', '4-6', '7-8', '9-11', '12-13') */
  targetAgeGroup?: string;
  /** Number of conversation rounds (default: 4, min: 2, max: 20) */
  conversationRounds: number;
  /** Optional target readiness score (50-90). Agent stops when reached OR rounds exhausted. */
  targetReadinessScore?: number;
  /** Exact number of sections for concept generation (1-10, default: 5) */
  sectionCount: number;
  /** Section density for section generation (default: 'standard') */
  sectionDensity: 'nano' | 'micro' | 'minimal' | 'compact' | 'standard' | 'detailed' | 'rich';
  /** Dialog density as percentage (0-100). Controls the amount of dialogue vs. narration in generated sections. */
  dialogDensity?: number;
}

// Note: BookPipelineState, ExportStudioPipelineState, TimelinePipelineState,
// AgentJobMetadata, AgentSubPipelineJobMetadata were removed in the
// R42-Closure-Sweep — they tracked sub-pipelines that no longer exist.
// Whiteboard-AP uses AgentPipelineState directly via the
// WhiteboardAgentPipelineOrchestrator (sys_jobs_pipeline-backed,
// no sys_jobs_export agent metadata).

// ============================================
// VIDEO DIRECTOR TYPES
// ============================================

/**
 * Animation presets available for clips.
 */
export type VideoAnimationType =
  | 'ken-burns'
  | 'static'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down';

/**
 * Transition presets available between clips.
 */
export type VideoTransitionType =
  | 'none'
  | 'crossfade'
  | 'fade-to-black'
  | 'dip-to-white'
  | 'dissolve'
  | 'iris-in'
  | 'iris-out'
  | 'wipe-right'
  | 'wipe-left'
  | 'blur';

/**
 * Per-moment output from the Video Director.
 */
export interface VideoDirectorMomentDecision {
  momentId: string;
  sectionId: string;

  /** Clip configuration */
  clip: {
    /** Animation preset for this image */
    animation: VideoAnimationType;
    /** Animation speed: slow for calm, medium for neutral, fast for action */
    animationSpeed: 'slow' | 'medium' | 'fast';
    /** Target duration in seconds (2.5 - 8.0) */
    durationSeconds: number;
    /** Entry transition from previous clip */
    entryTransition: {
      type: VideoTransitionType;
      durationSeconds: number;
    };
    /** Exit transition to next clip */
    exitTransition: {
      type: VideoTransitionType;
      durationSeconds: number;
    };
  };

  /** Animation variant strategy (optional — null if not needed) */
  animationVariant: {
    needed: boolean;
    startPrompt: string;
    endPrompt: string;
    numberOfImages: 2 | 3 | 4;
    reasoning: string;
  } | null;

  /** Why these decisions were made */
  reasoning: string;
}

/**
 * Full output from Video Director for the entire book.
 */
export interface VideoDirectorOutput {
  /** Per-moment decisions */
  moments: VideoDirectorMomentDecision[];
  /** Music mood per section */
  musicMoods: Array<{
    sectionId: string;
    mood: string;
    intensity: 'low' | 'medium' | 'high';
  }>;
  /** Overall pacing notes */
  pacingNotes: string;
}

// ============================================
// SCENE MAPPER TYPES
// ============================================

/**
 * Output from Scene Mapper LLM — maps sentences to visual moments.
 */
export interface SceneMapperOutput {
  mappings: Array<{
    momentId: string;
    sectionId: string;
    /** Indices of sentences assigned to this moment */
    sentenceIndices: number[];
    /** Start time from the first assigned sentence */
    speechStartSeconds: number;
    /** End time from the last assigned sentence */
    speechEndSeconds: number;
    reasoning: string;
  }>;
}

// ============================================
// ANIMATION DIRECTOR TYPES
// ============================================

/**
 * Output from Animation Director LLM — camera decisions for pre-timed moments.
 */
export interface AnimationDirectorOutput {
  moments: Array<{
    momentId: string;
    sectionId: string;
    animation: VideoAnimationType;
    animationSpeed: 'slow' | 'medium' | 'fast';
    entryTransition: { type: VideoTransitionType; durationSeconds: number };
    exitTransition: { type: VideoTransitionType; durationSeconds: number };
    reasoning: string;
  }>;
}

// ============================================
// PHASE HANDLER TYPE
// ============================================

/**
 * Function signature for phase handlers.
 * Each phase receives pipeline state + config and returns phase-specific output.
 */
export type PhaseHandler = (
  state: AgentPipelineState,
  config: AgentConfig
) => Promise<Record<string, unknown>>;
