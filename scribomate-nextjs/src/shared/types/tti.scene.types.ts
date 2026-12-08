/**
 * TTI Scene & Location Types
 *
 * Scene elements, locations, moment references, and cross-moment consistency types.
 * No internal TTI domain dependencies.
 *
 * @see tti.types.ts for root container types (IllustrationData)
 */

// ============================================
// MOMENT REFERENCE ANALYSIS TYPES
// ============================================

/** Category for visual elements in moment reference analysis (advanced mode) */
export type MomentRefElementCategory =
  | 'character'
  | 'object'
  | 'environment'
  | 'lighting'
  | 'texture';

/**
 * Extended visual element with category and shared flag.
 * Used by the advanced mode UI to let users pick which elements to transfer.
 */
export interface MomentRefVisualElement {
  /** Short name of the element */
  name: string;
  /** Visual identity description (colors, textures, shapes, proportions) */
  visualDescription: string;
  /** Element category for grouping in the UI */
  category: MomentRefElementCategory;
  /** Whether this element also appears in the target moment description */
  isShared: boolean;
  /**
   * Chain-of-thought reasoning explaining why this element does or does not
   * match a stage layer persistent element. Produced by the LLM before the
   * boolean flag to improve matching accuracy.
   */
  matchReasoning?: string;
  /**
   * True if this element matches a persistent element of the target location (STAGE LAYER).
   * When true, the element should be skipped in TRANSFER/EXCLUDE routing —
   * the STAGE LAYER handles its appearance independently.
   */
  isStageLayerElement?: boolean;
}

// ============================================
// MOMENT METADATA ENRICHMENT TYPES
// ============================================

/**
 * A structured visual element extracted from a moment scene.
 * Reuses MomentRefElementCategory for consistency with the Customize-Flow.
 */
export interface SceneElement {
  /** Short name of the element (e.g., "forest clearing") */
  name: string;
  /** Visual identity description (colors, textures, shapes) */
  visualDescription: string;
  /** Element category — same as MomentRefElementCategory */
  category: MomentRefElementCategory;
  /**
   * Spatial position within the location (free text, e.g. "north wall, left of window",
   * "center of room", "hanging above the fireplace"). Helps disambiguate multiple similar
   * elements (e.g. two doors) and anchors objects for consistent positioning across images.
   */
  position?: string;
  /**
   * Whether this element was explicitly pinned by the user (via Discover Props flow).
   * Pinned elements survive re-extraction merges — they are never overwritten by a
   * fresh LLM extraction. Elements without this flag (auto-extracted) may be replaced.
   */
  pinnedByUser?: boolean;
}

/**
 * A reusable scene location with stable ID for cross-moment grouping.
 * The LLM assigns a slug-based ID so the same location across sections is linked.
 */
export interface SceneLocation {
  /** Stable slug ID (e.g., "forest-clearing") — reuse across sections for same place */
  id: string;
  /** Human-readable name (e.g., "The Forest Clearing") */
  name: string;
  /** Visual description of the location */
  description: string;
  /**
   * Free-text spatial layout description — a "verbal floor plan" of the location.
   * Describes which elements are where relative to each other (e.g. "Narrow entrance hall.
   * Front door on north wall leading outside, doormat in front of it. Kitchen door on south
   * wall. Staircase on right wall."). Helps image models maintain consistent spatial
   * relationships across moments and close-up shots.
   */
  spatialComposition?: string;
  /** Persistent visual elements for this location (e.g., furniture, background objects) that apply across all moments here */
  persistentElements?: SceneElement[];
}

/**
 * A reference to another moment that shares visual context (location, characters, elements).
 * Uses stable IDs instead of fragile indices. Resolved post-LLM in API routes.
 */
export interface MomentRef {
  /** UUID of the referenced moment */
  momentId: string;
  /** UUID of the section containing the referenced moment */
  sectionId: string;
  /** Reason for the reference (e.g., "same forest clearing, same characters") */
  reason: string;
}

/**
 * Legacy index-based moment reference from LLM output (before resolution).
 * Also used for backward compatibility with old persisted data.
 */
export interface LegacyMomentRef {
  /** 0-based section index of the referenced moment */
  sectionIndex: number;
  /** 0-based moment index within that section */
  momentIndex: number;
  /** Reason for the reference (e.g., "same forest clearing, same characters") */
  reason: string;
}

/**
 * Summary of a moment from a previously extracted section.
 * Used as context for cross-section metadata enrichment.
 */
export interface PreviousSectionMoment {
  /** Moment UUID (for resolving refMoments to ID-based refs) */
  id?: string;
  title: string;
  description: string;
  sceneElements?: SceneElement[];
  sceneLocation?: SceneLocation;
  characterIds?: string[];
  mood?: string;
  visualElements?: string[];
}

/**
 * Context from a previously processed section, passed to the LLM
 * so it can assign consistent location IDs and reference moments.
 */
export interface PreviousSectionContext {
  /** 0-based section index */
  sectionIndex: number;
  /** Section UUID (for resolving refMoments to ID-based refs) */
  sectionId?: string;
  /** Section title */
  title: string;
  /** Moments extracted from this section */
  moments: PreviousSectionMoment[];
}
