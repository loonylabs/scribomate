/**
 * TTI UseCase Input/Result Types
 *
 * Request and result contracts for all illustration AI UseCases.
 * Imports: tti.character.types, tti.scene.types, tti.moment.types, model-config.types
 *
 * @see tti.api.types.ts for HTTP API request/response types
 */

import type { HeightCategory } from './tti.character.types';
import type {
  MomentRefVisualElement,
  SceneElement,
  SceneLocation,
  MomentRef,
  LegacyMomentRef,
  PreviousSectionContext,
} from './tti.scene.types';
import type { MomentAnchorContext, MomentDensity } from './tti.moment.types';

// ============================================
// USECASE INPUT TYPES
// ============================================

/**
 * Unified input for ExtractCharactersUnified UseCase.
 * Supports both Story Spark (protagonist-plus) and Whiteboard (all-characters) modes.
 */
export interface ExtractCharactersUnifiedInput {
  /** Story title for context */
  storyTitle: string;
  /** Story premise/concept */
  premise: string;
  /** Story sections (content for character extraction) */
  sections: Array<{
    title: string;
    content: string;
  }>;
  /**
   * Main character info (from Story Spark concept or Whiteboard extraction).
   * Used as additional context for protagonist identification.
   */
  mainCharacter?: {
    name: string;
    description?: string;
    traits?: string[];
    species?: string;
    gender?: string;
    appearance?: string;
  };
  /**
   * Optional existing characters from entities (Book Creator).
   * When provided, these serve as source material for extraction.
   */
  existingCharacters?: Array<{
    id: string;
    name: string;
    description?: string;
    traits?: string[];
    /**
     * Identity fields are treated as AUTHORITATIVE by the visual extract
     * (see the `EXISTING CHARACTERS` block in the system prompt). The LLM must
     * never deviate from them for existing characters — regression guard
     * against an observed gender flip in a Whiteboard run.
     */
    gender?: string;
    species?: string;
    role?: string;
    isProtagonist?: boolean;
  }>;
  /**
   * Supporting characters from story concept (Whiteboard).
   * Provides name + role hints for targeted character extraction.
   */
  supportingCharacters?: Array<{
    name: string;
    role: string;
    species?: string;
    gender?: string;
    appearance?: string;
  }>;
  /** Conversation history (Whiteboard) for character context */
  conversationContext?: string;
  /** Child's name from personalization (Story Spark) */
  childName?: string;
  /** Child's age for age-appropriate description */
  childAge?: number;
}

/**
 * Input for ExtractSectionMoments UseCase
 */
export interface ExtractSectionMomentsInput {
  /** The section to extract moments from */
  section: {
    title: string;
    content: string;
  };
  /** 0-based index of this section */
  sectionIndex: number;
  /** Total number of sections in the story */
  totalSections: number;
  /** Available characters for moment-character linking */
  characters: Array<{ id: string; name: string }>;
  /** Story title for context */
  storyTitle: string;
  /** Controls extraction count and prompt tone. Default: 'many' */
  momentDensity?: MomentDensity;
  /** Context from previously extracted sections for cross-section metadata enrichment */
  previousSections?: PreviousSectionContext[];
}

/**
 * Input for DiscoverSectionMoment UseCase
 * Finds ONE new moment in a section that is not yet covered by existing moments.
 */
export interface DiscoverSectionMomentInput {
  /** The section to analyze */
  section: {
    title: string;
    content: string;
  };
  /** Existing moments already extracted for this section */
  existingMoments: Array<{
    title: string;
    description: string;
    /** Anchor context passed through so the LLM knows which text spans are already covered */
    anchorContext?: MomentAnchorContext;
  }>;
  /** Existing locations already defined for this section — LLM must reuse exact IDs */
  existingLocations?: SceneLocation[];
  /** Available characters for moment-character linking */
  characters: Array<{ id: string; name: string }>;
  /** Story title for context */
  storyTitle: string;
  /** Context from previously extracted sections for cross-section metadata enrichment */
  previousSections?: PreviousSectionContext[];
  /** 0-based index of the current section (for refMoments) */
  sectionIndex?: number;
}

/**
 * Input for ReassignMomentLocation UseCase.
 * Analyzes whether a moment needs a different location (camera position)
 * and suggests an existing or new location.
 */
export interface ReassignMomentLocationInput {
  /** The moment to reassign */
  moment: {
    title: string;
    description: string;
    cameraPerspective?: string;
    mood?: string;
  };
  /** Current location assigned to this moment */
  currentLocation: SceneLocation;
  /** All available locations in the book's illustration data */
  availableLocations: SceneLocation[];
  /** Section content for narrative context */
  sectionContent: string;
  /** Story title for context */
  storyTitle: string;
}

/**
 * Result from ReassignMomentLocation UseCase.
 * Contains the LLM's reasoning and recommendation.
 */
export interface ReassignMomentLocationResult {
  /** LLM's chain-of-thought reasoning for the recommendation */
  reasoning: string;
  /** Whether to use an existing location or create a new one */
  recommendation: 'existing' | 'new' | 'keep';
  /** ID of the recommended existing location (when recommendation = 'existing') */
  locationId?: string;
  /** New location definition (when recommendation = 'new') */
  newLocation?: SceneLocation;
  /** Suggested camera perspective for this moment at the new/existing location */
  cameraPerspective?: string;
}

/**
 * Input for GenerateMomentImagePrompt UseCase
 * Transforms extracted moment data into an optimized, narrative TTI prompt.
 */
export interface GenerateMomentImagePromptInput {
  /** The moment description from ExtractSectionMomentsUseCase */
  momentDescription: string;
  /** Key visual elements identified in the scene (optional) */
  visualElements?: string[];
  /** Structured dynamic elements (actions, items) specific to this moment (optional) */
  sceneElements?: SceneElement[];
  /** Structured scene location (stage/background) including persistent elements (optional) */
  sceneLocation?: SceneLocation;
  /** Camera angle or viewpoint definition */
  cameraPerspective?: string;
  /** Mood/atmosphere of the moment (optional) */
  mood?: string;
  /** Characters present in this moment with their visual descriptions */
  characters: Array<{
    name: string;
    /** Visual description for TTI (e.g., "small fluffy rabbit with big brown eyes") */
    visualDescription: string;
    /** Body type / stature for proportion-aware composition (optional) */
    bodyType?: string;
    /** Relative height category for multi-character sizing (optional) */
    heightCategory?: HeightCategory;
  }>;
  /** Story title for context (optional) */
  storyTitle?: string;
}

/**
 * Result from GenerateMomentImagePrompt UseCase
 */
export interface GenerateMomentImagePromptResult {
  /** The optimized, narrative TTI prompt (WITHOUT character reference header) */
  prompt: string;
  /** Character names mentioned in the prompt (for validation) */
  mentionedCharacters: string[];
}

// ============================================
// COMPOSE MOMENT REF PROMPT TYPES
// ============================================

/**
 * Input for ComposeMomentRefPrompt UseCase.
 * Takes ALL inputs (section text, moment description, selected/deselected ref elements,
 * characters, style) and produces a single, intelligently composed TTI prompt.
 */
export interface ComposeMomentRefPromptInput {
  /** Full section/chapter text for context */
  sectionText: string;
  /** The moment description to illustrate */
  momentDescription: string;
  /** Visual elements selected for TRANSFER from the reference image */
  selectedElements: MomentRefVisualElement[];
  /** Visual elements to EXCLUDE from the reference image */
  deselectedElements: MomentRefVisualElement[];
  /** Characters present in this moment with their visual descriptions */
  characters: Array<{
    name: string;
    visualDescription: string;
    bodyType?: string;
    heightCategory?: HeightCategory;
  }>;
  /** Key visual elements identified in the scene (optional) */
  visualElements?: string[];
  /** Structured scene location (stage/background) including persistent elements (optional) */
  sceneLocation?: SceneLocation;
  /** Camera angle or viewpoint definition */
  cameraPerspective?: string;
  /** Mood/atmosphere of the moment (optional) */
  mood?: string;
  /** Story title for context (optional) */
  storyTitle?: string;
}

/**
 * Input for AnalyzeMomentRef UseCase.
 * Sends a reference image + target moment context to a vision LLM to identify
 * shared visual elements for cross-moment consistency.
 */
export interface AnalyzeMomentRefInput {
  /** Base64-encoded reference image data (without data: URI prefix) */
  imageBase64: string;
  /** MIME type of the reference image */
  imageMimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  /** Description of the TARGET moment (the new image being generated) */
  targetMomentDescription: string;
  /** Characters present in the target moment (for overlap detection) */
  targetCharacters?: Array<{ name: string; visualDescription: string }>;
  /** The location/setting where the target scene takes place (for background consistency) */
  targetLocation?: SceneLocation;
}

/**
 * Result from AnalyzeMomentRef UseCase.
 * Contains structured consistency instructions for the TTI prompt.
 */
export interface AnalyzeMomentRefResult {
  /** ALL visual elements from the reference image with categories (for advanced mode) */
  allElements: MomentRefVisualElement[];
}

/**
 * Data passed through the pipeline when a moment reference image is selected.
 * Sent from client → section-image/initiate route.
 */
export interface MomentRefData {
  /** Storage path of the reference image (for loading as TTI reference) */
  storagePath: string;
  /** Moment ID of the reference image source */
  sourceMomentId: string;
}

/**
 * Per-ref-image data for the tabbed element selection modal (multi-ref mode).
 * Each entry represents one reference image with its vision analysis state.
 * @since Multi-Ref Image Feature
 */
export interface RefImageElements {
  /** Source moment ID of the reference image */
  sourceMomentId: string;
  /** Display URL of the reference image */
  imageUrl: string;
  /** Storage path of the reference image */
  storagePath: string;
  /** All visual elements extracted by vision analysis */
  allElements: MomentRefVisualElement[];
  /** Whether vision analysis is in progress */
  isLoading: boolean;
  /** Error from vision analysis (null if ok) */
  error: string | null;
}

/**
 * Result from ExtractSectionMoments UseCase (before IDs assigned)
 */
export interface ExtractSectionMomentsResult {
  /** Master locations defined for this section with their persistent elements */
  locations?: SceneLocation[];
  /** Extracted moments (IDs will be assigned by the API layer) */
  moments: Array<{
    title: string;
    description: string;
    visualElements: string[];
    mood: string;
    /** Character IDs present in this moment (can be empty for landscape scenes) */
    characterIds: string[];
    /** Anchor context for positioning in section text (optional - graceful degradation) */
    anchorContext?: MomentAnchorContext;
    /** Structured scene elements specific to this moment (dynamic interactions) */
    sceneElements?: SceneElement[];
    /** Reference to the master location's ID for this moment */
    locationId?: string;
    /** Legacy: Location metadata with stable slug ID */
    sceneLocation?: SceneLocation;
    /** Camera angle or viewpoint definition */
    cameraPerspective?: string;
    /** Raw index-based refs from LLM output (resolved to ID-based MomentRef[] in API route) */
    rawRefMoments?: LegacyMomentRef[];
  }>;
}

// Re-export scene types that UseCase consumers commonly need alongside input types
export type {
  MomentRefVisualElement,
  SceneElement,
  SceneLocation,
  MomentRef,
  LegacyMomentRef,
  PreviousSectionContext,
};
export type { MomentAnchorContext, MomentDensity };
export type { HeightCategory };
