/**
 * TTI Moment Types
 *
 * Section moments, anchors, image placement, and density types.
 * Imports: tti.scene.types (SceneElement, SceneLocation, MomentRef),
 *          tti.animation.types (MomentEffect)
 *
 * @see tti.types.ts for root container types (IllustrationData)
 */

import type { SceneElement, SceneLocation, MomentRef } from './tti.scene.types';
import type { MomentEffect } from './tti.animation.types';

export type { SceneElement, SceneLocation, MomentRef };

// ============================================
// IMAGE STORAGE TYPES
// ============================================

/**
 * Section image data stored in book_data.illustration.sections[sectionId]
 * @deprecated Use SectionIllustration with moments instead for new implementations
 */
export interface SectionImage {
  /** The prompt used for generation */
  prompt: string;
  /** Signed URL to the generated image (expires, needs refresh) */
  imageUrl: string;
  /** Storage path for the image (userId/bookId/filename) */
  storagePath: string;
  /** When the image was generated (ISO string) */
  generatedAt: string;
}

// ============================================
// SECTION MOMENTS TYPES (Multi-Image Feature)
// ============================================

/**
 * Single anchor point with keywords and sentence for text matching.
 */
export interface AnchorPoint {
  /** 3-5 unique keywords from the specific passage in the section */
  keywords: string[];
  /** LLM's quote or paraphrase of the key sentence anchoring this point */
  approximateSentence: string;
}

/**
 * Anchor context for positioning a moment within section text.
 * Used for precise image placement in PDF export.
 * Contains start and end anchors to define the moment's text range.
 */
export interface MomentAnchorContext {
  /** Anchor for the START of the moment (first relevant sentence) */
  start: AnchorPoint;
  /** Anchor for the END of the moment (last relevant sentence) - used for image placement */
  end: AnchorPoint;
}

/**
 * Controls how many moments are extracted and how the prompt is phrased.
 * - 'few'      → 2-3 moments, focus on key scenes
 * - 'standard' → 4-5 moments, visually distinct scenes
 * - 'many'     → 6-7 moments, rich visual coverage
 * - 'maximum'  → 8-9 moments, every visual beat
 */
export type MomentDensity = 'few' | 'standard' | 'many' | 'maximum';

/**
 * Range configuration for each MomentDensity preset.
 */
export interface MomentDensityRange {
  min: number;
  max: number;
}

/**
 * A visual "moment" extracted from a section.
 * Each section can have multiple moments, each with its own image.
 */
export interface SectionMoment {
  /** Unique identifier for this moment */
  id: string;
  /** Short descriptive title (e.g., "Der Drache erwacht") */
  title: string;
  /** Visual description suitable for TTI generation */
  description: string;
  /** Source of this moment: AI-extracted or manually created */
  source?: 'ai' | 'manual';
  /** Key visual elements in the scene */
  visualElements?: string[];
  /** Mood/atmosphere of the moment */
  mood?: string;
  /** IDs of characters present in this moment (for multi-reference image generation) */
  characterIds?: string[];
  /** Anchor context for positioning this moment in the section text (PDF export) */
  anchorContext?: MomentAnchorContext;
  /** Structured scene elements extracted from this moment (for cross-moment consistency) */
  sceneElements?: SceneElement[];
  /**
   * Reference to the central location store (illustration.locations[sceneLocationId]).
   * Replaces the old embedded sceneLocation object for consistent cross-moment location data.
   */
  sceneLocationId?: string;
  /** Camera angle or viewpoint definition (e.g. "close-up", "wide-angle", "from behind") */
  cameraPerspective?: string;
  /** References to other moments sharing visual context (location, characters, elements) */
  refMoments?: MomentRef[];
  /**
   * Optimized TTI prompt from preprocessing (GenerateMomentImagePromptUseCase).
   * Populated after first image generation. Reused on regeneration to save credits.
   * Does NOT include CHARACTER REFERENCE header - that's added at generation time.
   */
  optimizedPrompt?: string;
  /**
   * Aspect ratio for image generation (default: '1:1').
   * For video exports, '16:9' provides better quality and composition.
   */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Image data (populated after generation) */
  image?: {
    /** Storage path in Supabase bucket */
    storagePath: string;
    /** Signed URL (expires, needs refresh) */
    imageUrl: string;
    /** Actual TTI prompt used for generation */
    prompt: string;
    /** ISO timestamp of generation */
    generatedAt: string;
    /** Aspect ratio of this image (for detection and validation) */
    aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  };
}

/**
 * Section illustration data with multiple moments.
 * Replaces the single-image SectionImage model.
 */
export interface SectionIllustration {
  /** List of extracted moments for this section */
  moments: SectionMoment[];
  /** When moments were extracted (ISO string) */
  extractedAt?: string;
}

/**
 * Confirmed placement for a moment image in exports (PDF, Video).
 * Stored when user manually confirms or repositions an image.
 */
export interface MomentPlacement {
  /** 0-based paragraph index. -1 = before first paragraph, 0 = after first paragraph */
  afterParagraphIndex: number;
  /** ISO timestamp when position was confirmed */
  setAt: string;
  /** Sentence-level snap point key (e.g. "p0s2") for inline positioning within the paragraph */
  snapPointKey?: string;
  /** Visual effects to apply (reserved for future use) */
  effects?: MomentEffect[];
}

// Runtime helpers (isSectionIllustration, isLegacySectionImage, getSceneLocation)
// moved to tti.moment.helpers.ts — keeps this file pure types → 0 test cascade.
