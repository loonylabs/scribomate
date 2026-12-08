/**
 * TTV (Text-to-Video) Types for Scribomate
 *
 * Centralized type definitions for video generation, storage,
 * and integration with the @loonylabs/ttv-middleware.
 *
 * Follows the pattern of tti.types.ts - all TTV types in one place.
 *
 * @see TTV Integration Plan
 */

import type { TemperaturePreset, ReasoningEffort } from '@/shared/types/model-config.types';

// ============================================
// VIDEO GENERATION MODELS
// ============================================

/**
 * Available Veo models for video generation.
 * Model names match Google Veo API identifiers.
 */
export type VeoModel =
  | 'veo-2.0-generate-001'       // Stable Veo 2
  | 'veo-3.0-fast-generate-001'  // Veo 3 Fast (recommended - fast + affordable)
  | 'veo-3.0-generate-001'       // Veo 3 with native audio
  | 'veo-3.1-generate-001'       // Veo 3.1 with 4K support
  | 'veo-3.1-fast-generate-001'; // Veo 3.1 Fast

/**
 * Default model for TTV generation.
 * Veo 3 Fast provides good balance of speed, quality, and cost.
 */
export const TTV_DEFAULT_MODEL: VeoModel = 'veo-3.0-fast-generate-001';

/**
 * Supported video durations in seconds.
 * Veo supports 4-8 second videos.
 */
export type VideoDuration = 4 | 5 | 6 | 7 | 8;

/**
 * Default video duration in seconds.
 */
export const TTV_DEFAULT_DURATION: VideoDuration = 6;

/**
 * Supported video aspect ratios.
 */
export type VideoAspectRatio = '16:9' | '9:16' | '1:1';

/**
 * Default aspect ratio for videos.
 */
export const TTV_DEFAULT_ASPECT_RATIO: VideoAspectRatio = '16:9';

// ============================================
// VIDEO STATE TYPES
// ============================================

/**
 * Status of a moment video generation.
 */
export type MomentVideoStatus =
  | 'idle'               // Not started
  | 'generating-prompt'  // Generating optimized prompt via LLM
  | 'pending'            // Job submitted, waiting in queue
  | 'processing'         // Video generation in progress
  | 'completed'          // Video generated successfully
  | 'error';             // Generation failed

/**
 * State of a single moment video.
 * Used in UI state management and API responses.
 */
export interface MomentVideoState {
  /** Unique identifier for the moment */
  momentId: string;
  /** Section containing this moment */
  sectionId: string;
  /** Optimized video prompt (from LLM preprocessing) */
  prompt?: string;
  /** Export job ID (from initiate API) */
  jobId?: string;
  /** Current status */
  status: MomentVideoStatus;
  /**
   * URL the video is rendered with. Post-Big-Bang this carries a
   * `blob:` URL resolved from `mediaRef` via the shared cache — no
   * Railway egress.
   */
  videoUrl?: string;
  /**
   * Typed media reference (post-Big-Bang). The hook uses this to drive
   * blob-URL resolution; consumers can read it directly to render via
   * `<GDriveVideo mediaRef={mediaRef}>`.
   */
  mediaRef?: import('@/lib/storage/mediaRef.types').MediaRef | null;
  /** Storage path for video (persistent) */
  storagePath?: string;
  /** Video duration in seconds */
  durationSeconds?: number;
  /** Error message if status is 'error' */
  error?: string;
  /** ISO timestamp of generation */
  generatedAt?: string;
}

/**
 * Video data stored in SectionMoment (mirrors image structure).
 */
export interface MomentVideo {
  /** Storage path in Supabase bucket (userId/bookId/sections/sectionId/moments/momentId.mp4) */
  storagePath: string;
  /** Signed URL (expires, needs refresh) */
  videoUrl: string;
  /** Video duration in seconds */
  durationSeconds: number;
  /** Actual TTV prompt used for generation */
  prompt: string;
  /** Model used for generation */
  model: string;
  /** ISO timestamp of generation */
  generatedAt: string;
}

// ============================================
// TTV GENERATION TYPES
// ============================================

/**
 * TTV generation request for internal use.
 * Maps to @loonylabs/ttv-middleware TTVRequest.
 */
export interface TTVGenerationRequest {
  /** The scene/content prompt */
  prompt: string;
  /** Model to use (default: veo-3.0-fast-generate-001) */
  model?: VeoModel;
  /** Video duration in seconds (default: 6) */
  duration?: VideoDuration;
  /** Aspect ratio (default: 16:9) */
  aspectRatio?: VideoAspectRatio;
  /** Reference image to use as first frame (moment image) */
  referenceImage?: {
    base64: string;
    mimeType: string;
  };
  /** Whether to generate audio (default: false for storybook videos) */
  generateAudio?: boolean;
  /**
   * Dry mode - validate and log request without making actual API calls.
   * Default: false
   */
  dry?: boolean;
}

/**
 * TTV generation result returned from service.
 * Contains video data and metadata for storage and billing.
 */
export interface TTVGenerationResult {
  /** Video data as Buffer (if downloaded) or undefined */
  videoBuffer?: Buffer;
  /** URL to generated video (expires) */
  videoUrl?: string;
  /** Video MIME type (typically video/mp4) */
  mimeType: string;
  /** @deprecated Storage path where video was uploaded (use storageRef instead) */
  storagePath: string;
  /** Signed URL for immediate access (1 hour expiry) */
  signedUrl: string;
  /** Storage reference for metadata (GDSA-04) */
  storageRef?: import('@/lib/storage').StorageReference;
  /** Video duration in seconds */
  durationSeconds: number;
  /** Usage metrics for billing */
  usage: {
    videosGenerated: number;
    totalDurationSeconds: number;
    modelId: string;
  };
  /** Billing info if provider returns it */
  billing?: {
    cost: number;
    currency: string;
    source: 'provider' | 'estimated';
  };
  /**
   * True if this result is from a dry run (no actual API call made).
   */
  dryRun?: boolean;
}

// ============================================
// ERROR TYPES
// ============================================

/**
 * Error codes for TTV operations
 */
export type TTVErrorCode =
  | 'INVALID_REQUEST'
  | 'QUOTA_EXCEEDED'
  | 'PROVIDER_ERROR'
  | 'STORAGE_ERROR'
  | 'UNAUTHORIZED'
  | 'AUTH_REQUIRED'
  | 'POLLING_TIMEOUT'
  | 'CONTENT_MODERATED';

/**
 * TTV-specific error class
 */
export class TTVOperationError extends Error {
  constructor(
    message: string,
    public readonly code: TTVErrorCode,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'TTVOperationError';
  }
}

// ============================================
// USECASE INPUT TYPES
// ============================================

/**
 * Input for GenerateMomentVideoPrompt UseCase.
 * Transforms moment data into an optimized, cinematic video prompt.
 */
export interface GenerateMomentVideoPromptInput {
  /** The moment description from ExtractSectionMomentsUseCase */
  momentDescription: string;
  /** Key visual elements identified in the scene (optional) */
  visualElements?: string[];
  /** Mood/atmosphere of the moment (optional) */
  mood?: string;
  /** Characters present in this moment with their visual descriptions */
  characters: Array<{
    name: string;
    /** Visual description for TTV */
    visualDescription: string;
  }>;
  /** Story title for context (optional) */
  storyTitle?: string;
}

/**
 * Result from GenerateMomentVideoPrompt UseCase
 */
export interface GenerateMomentVideoPromptResult {
  /** The optimized, cinematic TTV prompt */
  prompt: string;
  /** Suggested camera movements */
  cameraMotion?: string;
  /** Suggested subject animations */
  subjectAnimation?: string;
  /** Character names mentioned in the prompt */
  mentionedCharacters: string[];
}

// ============================================
// API REQUEST TYPES
// ============================================

/**
 * Request body for POST /api/exports/moment-video/generate-prompt
 */
export interface GenerateMomentVideoPromptApiRequest {
  bookId: string;
  /** The moment description */
  momentDescription: string;
  /** Key visual elements (optional) */
  visualElements?: string[];
  /** Mood/atmosphere (optional) */
  mood?: string;
  /** Characters with their visual descriptions */
  characters: Array<{
    name: string;
    visualDescription: string;
  }>;
  /** Story title for context (optional) */
  storyTitle?: string;
  model?: string;
  temperaturePreset?: TemperaturePreset;
  reasoningEffort?: ReasoningEffort;
}

/**
 * Request body for POST /api/exports/moment-video/initiate
 */
export interface InitiateMomentVideoApiRequest {
  bookId: string;
  sectionId: string;
  momentId: string;
  /** Optimized video prompt */
  prompt: string;
  /** Veo model to use */
  model?: VeoModel;
  /** Video duration in seconds */
  duration?: VideoDuration;
  /** Aspect ratio */
  aspectRatio?: VideoAspectRatio;
  /** Reference image storage path (moment image to animate) */
  referenceImagePath?: string;
  /** Whether to generate audio */
  generateAudio?: boolean;
  /** Dry mode for debugging */
  dry?: boolean;
}

// ============================================
// API RESPONSE TYPES
// ============================================

/**
 * Base quota info returned by video API responses
 */
export interface VideoQuotaInfo {
  creditsUsed: number;
  creditsRemaining: number;
  costDollars: number;
}

/**
 * Response for POST /api/exports/moment-video/generate-prompt
 */
export interface GenerateMomentVideoPromptApiResponse {
  success: boolean;
  data: {
    /** The optimized video prompt */
    prompt: string;
    /** Suggested camera motion */
    cameraMotion?: string;
    /** Suggested subject animation */
    subjectAnimation?: string;
    /** Character names mentioned */
    mentionedCharacters: string[];
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
  quotaInfo: VideoQuotaInfo;
}

/**
 * Response for POST /api/exports/moment-video/initiate
 */
export interface InitiateMomentVideoApiResponse {
  success: boolean;
  jobId: string;
  status: 'PENDING';
  sectionId: string;
  momentId: string;
  estimatedWaitMs: number;
  message: string;
  dryRun?: boolean;
}

/**
 * Video job status in history response
 */
export interface MomentVideoJob {
  jobId: string;
  sectionId: string;
  momentId: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';
  videoUrl?: string;
  storagePath?: string;
  /**
   * Typed media reference (post-Big-Bang). Replaces the legacy `fileUrl`
   * proxy-URL field. Resolved to a blob URL by `useMomentVideos` and
   * surfaced as `videoUrl` for downstream consumers.
   */
  mediaRef?: import('@/lib/storage/mediaRef.types').MediaRef | null;
  durationSeconds?: number;
  prompt?: string;
  model?: string;
  error?: string;
  createdAt: string;
  completedAt?: string;
}

/**
 * Moment video status in history response
 */
export interface MomentVideoStatusResponse {
  momentId: string;
  sectionId: string;
  hasVideo: boolean;
  lastExport: {
    id: string;
    completedAt: string;
    expiresAt: string | null;
    fileSizeBytes: number | null;
    durationSeconds: number | null;
    format: string | null;
    aspectRatio: string | null;
    model: string | null;
    prompt: string | null;
    storagePath: string | null;
    hasAudio: boolean | null;
  } | null;
  /**
   * Typed media reference for the moment video. Resolved to a blob URL
   * by `useMomentVideos` and surfaced via `MomentVideoState.videoUrl`.
   */
  mediaRef: import('@/lib/storage/mediaRef.types').MediaRef | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
}

/**
 * Section video status in history response
 */
export interface SectionVideoStatusResponse {
  sectionId: string;
  sectionName: string;
  moments: MomentVideoStatusResponse[];
  completedCount: number;
  processingCount: number;
}

/**
 * Response for GET /api/exports/moment-video/history/[bookId]
 */
export interface MomentVideoHistoryApiResponse {
  success: boolean;
  data: {
    jobs: MomentVideoJob[];
    sections: SectionVideoStatusResponse[];
    summary: {
      total: number;
      pending: number;
      processing: number;
      completed: number;
      error: number;
      totalMoments: number;
      momentsWithVideos: number;
    };
  };
}
