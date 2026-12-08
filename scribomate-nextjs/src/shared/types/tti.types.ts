/**
 * TTI (Text-to-Image) Core Types for Scribomate
 *
 * Root container types and TTI generation infrastructure.
 * Domain-specific types have been split into dedicated files:
 *
 * @see tti.character.types.ts — CharacterVisualDetails, IllustrationCharacter, CharacterOutfit, etc.
 * @see tti.scene.types.ts    — SceneElement, SceneLocation, MomentRef, etc.
 * @see tti.moment.types.ts   — SectionMoment, SectionIllustration, MomentPlacement, etc.
 * @see tti.animation.types.ts — TimelineClipData, ClipAnimationData, TimelineLayoutData, etc.
 * @see tti.layout.types.ts   — MomentLayout, EpubBookLayout, FlowEditorState, etc.
 * @see tti.usecase.types.ts  — ExtractCharactersUnifiedInput, GenerateMomentImagePromptInput, etc.
 * @see tti.api.types.ts      — ExtractSectionMomentsApiRequest, IllustrationQuotaInfo, etc.
 */

import type { IllustrationCharacter } from './tti.character.types';
import type { SceneLocation } from './tti.scene.types';
import type {
  SectionMoment,
  SectionIllustration,
  SectionImage,
  MomentPlacement,
} from './tti.moment.types';
import type { MomentLayout } from './tti.layout.types';

// ============================================
// PARTIAL TYPES FOR ILLUSTRATION INPUT
// (Less strict than full StoryConcept/StorySection)
// ============================================

/**
 * Partial story concept for illustration purposes.
 * Only requires fields needed for visual description extraction.
 */
export interface IllustrationConcept {
  title: string;
  premise: string;
  mainCharacter?: {
    name: string;
    description?: string;
    traits?: string[];
  };
  setting?: {
    name: string;
    description?: string;
    atmosphere?: string;
  };
  tone?: string;
}

/**
 * Partial story section for illustration purposes.
 * Only requires fields needed for image prompt generation.
 */
export interface IllustrationSection {
  index?: number;
  title: string;
  content?: string;
  outline?: string;
}

// ============================================
// MAIN CONTAINER TYPE
// ============================================

/**
 * Main illustration data structure stored in book_data.illustration
 * This is persisted in the exp_books.book_data JSONB column.
 */
export interface IllustrationData {
  /** Selected style reference image IDs (max 1, optional) */
  styleReferenceIds?: string[];

  /**
   * Characters prepared for illustration.
   * For Story Spark: Array contains single protagonist character (characters[0]).
   * For Whiteboard/Book Creator: Array contains multiple characters.
   */
  characters?: IllustrationCharacter[];

  /**
   * Section illustrations keyed by section ID.
   * New format: SectionIllustration with moments array.
   * Legacy format: SectionImage (single image) - will be migrated on access.
   */
  sections: Record<string, SectionIllustration | SectionImage>;

  /**
   * Layout settings for moment image selection and positioning.
   * Stores which moments should be included in exports per section.
   */
  momentLayout?: MomentLayout;

  /**
   * TTS audio data per section (sectionId → audio info).
   * Populated by the Export Studio pipeline's tts-generation phase.
   * @since Pipeline Split v1.0
   */
  audio?: Record<string, { audioUrl: string; durationSeconds: number; jobId?: string }>;

  /**
   * Persisted Video Director output.
   * Populated by the Timeline pipeline's video-director phase.
   * Allows the timeline-assembly phase to read from DB instead of in-memory state.
   * Uses inline import to avoid circular dependency with services layer.
   * @since Pipeline Split v1.0
   */
  videoDirector?: import('@/lib/services/agent/agent.types').VideoDirectorOutput;

  /**
   * Central location store for all unique SceneLocation objects used in this book.
   * Keyed by location ID (e.g., "forest-clearing"). Moments reference locations via
   * their sceneLocationId field instead of embedding the full SceneLocation object.
   * This prevents redundancy and ensures pinned persistentElements are consistent
   * across all moments that share the same location.
   */
  locations?: Record<string, SceneLocation>;

  /**
   * @deprecated Use momentLayout instead. Kept for backward compatibility during migration.
   */
  pdfSettings?: MomentLayout;
}

/**
 * Targeted moment update payload for race-condition-safe atomic updates.
 * Instead of sending entire sections with potentially stale data,
 * the client sends only the delta (sectionId + momentId + changed fields).
 * The server reads fresh DB state, finds the exact moment, and applies the delta.
 *
 * @since Race Condition Fix v2.0
 */
export interface MomentUpdate {
  sectionId: string;
  momentId: string;
  image?: NonNullable<SectionMoment['image']>;
  optimizedPrompt?: string;
  title?: string;
  description?: string;
  /** Reassign this moment to a different location */
  sceneLocationId?: string;
  /** Update camera perspective (typically after location reassignment) */
  cameraPerspective?: string;
  mood?: string;
  visualElements?: string[];
}

/**
 * Extended payload for saveIllustrationData that supports both
 * normal partial updates AND targeted moment updates.
 */
export type IllustrationSavePayload = Partial<IllustrationData> & {
  momentUpdate?: MomentUpdate;
  /** Atomic update for a single location in the central locations store. */
  locationUpdate?: { id: string; location: SceneLocation };
};

// Runtime helpers (getPrimaryCharacter, hasCharacters) moved to tti.helpers.ts
// — keeps this file pure types → 0 test cascade on IllustrationData changes.

// ============================================
// TTI GENERATION TYPES
// ============================================

/**
 * TTI generation request for internal use.
 * Maps to @loonylabs/tti-middleware TTIRequest.
 */
export interface TTIGenerationRequest {
  /** The scene/content prompt */
  prompt: string;
  /**
   * Reference images for character consistency.
   * - With subjectDescription: Template Mode (single character or combined description)
   * - Without subjectDescription: Raw Mode (index-based references in prompt)
   */
  referenceImages?: Array<{
    base64: string;
    mimeType: string;
    /** Description of the subject (optional - omit for Raw Mode) */
    subjectDescription?: string;
  }>;
  /** Aspect ratio (default: 1:1) */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /**
   * Dry mode - validate and log request without making actual API calls.
   * Useful for development and debugging without incurring API costs.
   * When enabled:
   * - Request is validated as normal
   * - Request is logged via TTIDebugger (if enabled)
   * - A mock response is returned (no actual image generation)
   * - No storage upload (returns placeholder paths)
   * Default: false
   */
  dry?: boolean;
  /** TTI model to use (middleware model ID). If not set, uses default (gemini-flash-image). */
  model?: string;

  // ── Masking / Inpainting ────────────────────────────────────────────────
  // Requires model: 'imagen-capability'. When baseImage + maskImage are set,
  // the middleware routes through editWithImagen() instead of text-to-image.
  // editMode defaults to 'inpainting-insert' (fill masked area per prompt).

  /**
   * Base image to edit (inpainting/masking mode).
   * When provided, maskImage is required and model must be 'imagen-capability'.
   */
  baseImage?: { base64: string; mimeType: string };

  /**
   * Mask image for inpainting. White pixels = regenerate, black pixels = preserve.
   * Must have identical dimensions to baseImage.
   */
  maskImage?: { base64: string; mimeType: string };

  /**
   * Edit operation to perform on the masked region.
   * Defaults to 'inpainting-insert' if not specified.
   */
  editMode?: 'inpainting-insert' | 'inpainting-remove' | 'background-swap' | 'outpainting';

  /**
   * Expands mask boundary to smooth hard edges from hand-drawn masks (0.0–1.0).
   * Default: 0.01 (applied by middleware).
   */
  maskDilation?: number;
}

/**
 * TTI generation result returned from service.
 * Contains image data and metadata for storage and billing.
 */
export interface TTIGenerationResult {
  /** Base64-encoded image data */
  imageBase64: string;
  /** MIME type (image/png or image/jpeg) */
  mimeType: string;
  /** @deprecated Storage path where image was uploaded (use storageRef instead) */
  storagePath: string;
  /** Signed URL for immediate access (1 hour expiry) */
  signedUrl: string;
  /** Storage reference for metadata (GDSA-04) */
  storageRef?: import('@/lib/storage').StorageReference;
  /** Usage metrics for billing */
  usage: {
    imagesGenerated: number;
    modelId: string;
  };
  /** Billing info if provider returns it */
  billing?: {
    cost: number;
    currency: string;
  };
  /**
   * True if this result is from a dry run (no actual API call made).
   * Callers should skip credit deduction and use for validation only.
   */
  dryRun?: boolean;
}

// ============================================
// ERROR TYPES
// ============================================

/**
 * Error codes for TTI operations
 */
export type TTIErrorCode =
  | 'INVALID_REQUEST'
  | 'QUOTA_EXCEEDED'
  | 'PROVIDER_ERROR'
  | 'STORAGE_ERROR'
  | 'UNAUTHORIZED'
  | 'AUTH_REQUIRED';

// TTIOperationError class moved to tti.helpers.ts — keeps this file pure types.

// ============================================
// RE-EXPORTS (domain types used alongside IllustrationData)
// ============================================

// These re-exports exist for consumers that need IllustrationData AND domain types
// in the same import. New code should import directly from domain files.
export type { SectionMoment, SectionIllustration, SectionImage, MomentPlacement };
export type { MomentLayout };
export type { IllustrationCharacter };
export type { SceneLocation };
