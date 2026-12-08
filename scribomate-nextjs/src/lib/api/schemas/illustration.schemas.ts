/**
 * Zod Schemas for Illustration API Routes
 *
 * Provides type-safe request validation for TTI illustration endpoints.
 * Follows the same pattern as other API schemas in this directory.
 */

import { z } from 'zod';

// ============================================
// EXTRACT CHARACTERS UNIFIED REQUEST SCHEMA
// ============================================

/**
 * Main character info for Story Spark extraction
 */
const mainCharacterSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  traits: z.array(z.string()).optional(),
  species: z.string().optional(),
  gender: z.string().optional(),
  appearance: z.string().optional(),
});

/**
 * Section schema for character extraction
 */
const sectionForCharactersSchema = z.object({
  title: z.string(),
  content: z.string(),
});

/**
 * Existing character schema for Book Creator entities.
 *
 * Identity fields (gender/species/role/isProtagonist) are authoritative:
 * the visual-extract LLM must take them over 1:1 and must not "guess" or
 * flip them on existing characters — this is the regression guard against
 * a bug where a Whiteboard run flipped a character's gender.
 */
const existingCharacterSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  traits: z.array(z.string()).optional(),
  gender: z.string().optional(),
  species: z.string().optional(),
  role: z.string().optional(),
  isProtagonist: z.boolean().optional(),
});

/**
 * Unified schema for character extraction.
 * Supports both Story Spark (protagonist-plus) and Whiteboard (all-characters) modes.
 */
export const extractCharactersUnifiedRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** Story title for context */
  storyTitle: z.string().min(1, 'Story title is required'),
  /** Story premise/concept */
  premise: z.string().optional().default(''),
  /** Story sections (content for character extraction) */
  sections: z.array(sectionForCharactersSchema).min(1, 'At least one section is required'),
  /** Main character info from Story Spark concept */
  mainCharacter: mainCharacterSchema.optional(),
  /** Existing characters from entities (Book Creator) */
  existingCharacters: z.array(existingCharacterSchema).optional(),
  /** Supporting characters from story concept (Whiteboard) */
  supportingCharacters: z
    .array(z.object({
      name: z.string(),
      role: z.string(),
      species: z.string().optional(),
      gender: z.string().optional(),
      appearance: z.string().optional(),
    }))
    .optional(),
  /** Conversation context (Whiteboard) */
  conversationContext: z.string().optional(),
  /** Child's name from personalization (Story Spark) */
  childName: z.string().optional(),
  /** Child's age for age-appropriate description */
  childAge: z.number().min(0).max(99).optional(),
  /**
   * Extraction mode:
   * - 'protagonist-plus': Protagonist + optional sidekick (max 2)
   * - 'all-characters': All important characters (max 5)
   */
  mode: z.enum(['protagonist-plus', 'all-characters']),
  /** Source workflow */
  source: z.enum(['mira-cards', 'whiteboard', 'book-creator']),
  bookLanguage: z.enum(['de', 'en']).optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type ExtractCharactersUnifiedRequestBody = z.infer<typeof extractCharactersUnifiedRequestSchema>;

// ============================================
// TRANSLATE PROTAGONIST REQUEST SCHEMA
// ============================================

/**
 * Character schema for translation (unified IllustrationCharacter format)
 */
const characterForTranslationSchema = z.object({
  id: z.string(),
  name: z.string(),
  visualDescription: z.string().min(1, 'Visual description is required'),
  details: z.object({
    appearance: z.string(),
    clothing: z.string(),
    distinctiveFeatures: z.string(),
    age: z.string(),
    personality: z.string(),
  }).optional(),
  source: z.enum(['mira-cards', 'whiteboard', 'book-creator']),
});

export const translateProtagonistRequestSchema = z.object({
  character: characterForTranslationSchema,
  sourceLanguage: z.enum(['de', 'en']),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
  bookId: z.string().uuid().optional(),
});

export type TranslateProtagonistRequestBody = z.infer<typeof translateProtagonistRequestSchema>;

// ============================================
// EXTRACT SECTION MOMENTS REQUEST SCHEMA
// ============================================

/**
 * Section data for moment extraction
 */
const sectionForMomentsSchema = z.object({
  title: z.string().min(1, 'Section title is required'),
  content: z.string().min(1, 'Section content is required'),
});

/**
 * Character reference for moment extraction
 */
const characterForMomentsSchema = z.object({
  id: z.string().min(1, 'Character ID is required'),
  name: z.string().min(1, 'Character name is required'),
});

// ============================================
// SHARED METADATA SUB-SCHEMAS (for moment enrichment)
// ============================================

export const sceneElementSchema = z.object({
  name: z.string(),
  visualDescription: z.string(),
  category: z.enum(['character', 'object', 'environment', 'lighting', 'texture']),
  position: z.string().optional(),
  pinnedByUser: z.boolean().optional(),
});

export const sceneLocationSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  spatialComposition: z.string().optional(),
  persistentElements: z.array(sceneElementSchema).optional(),
});

const previousSectionMomentSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  description: z.string(),
  sceneElements: z.array(sceneElementSchema).optional(),
  sceneLocation: sceneLocationSchema.optional(),
  characterIds: z.array(z.string()).optional(),
  mood: z.string().optional(),
  visualElements: z.array(z.string()).optional(),
});

const previousSectionSchema = z.object({
  sectionIndex: z.number().min(0),
  sectionId: z.string().optional(),
  title: z.string(),
  moments: z.array(previousSectionMomentSchema),
});

export const extractSectionMomentsRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sectionId: z.string().min(1, 'Section ID is required'),
  section: sectionForMomentsSchema,
  sectionIndex: z.number().min(0, 'Section index must be non-negative'),
  totalSections: z.number().min(1, 'Total sections must be at least 1'),
  characters: z.array(characterForMomentsSchema),
  storyTitle: z.string().min(1, 'Story title is required'),
  /** Controls how many moments are extracted and the prompt tone. Default: 'maximum' */
  momentDensity: z.enum(['few', 'standard', 'many', 'maximum']).optional(),
  /** Context from previously extracted sections for cross-section metadata enrichment */
  previousSections: z.array(previousSectionSchema).optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type ExtractSectionMomentsRequestBody = z.infer<typeof extractSectionMomentsRequestSchema>;

// ============================================
// DISCOVER SECTION MOMENT REQUEST SCHEMA
// ============================================

const anchorPointSchema = z.object({
  keywords: z.array(z.string()),
  approximateSentence: z.string(),
});

const anchorContextSchema = z.object({
  start: anchorPointSchema,
  end: anchorPointSchema,
});

/**
 * Existing moment summary for gap analysis.
 * anchorContext is optional — when present the LLM knows which text spans are covered.
 */
const existingMomentSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  anchorContext: anchorContextSchema.optional(),
});

export const discoverSectionMomentRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sectionId: z.string().min(1, 'Section ID is required'),
  section: sectionForMomentsSchema,
  existingMoments: z.array(existingMomentSchema),
  /** Existing locations for this section — passed so the LLM can reuse exact IDs */
  existingLocations: z.array(sceneLocationSchema).optional(),
  characters: z.array(characterForMomentsSchema),
  storyTitle: z.string().min(1, 'Story title is required'),
  /** Context from previously extracted sections for cross-section metadata enrichment */
  previousSections: z.array(previousSectionSchema).optional(),
  /** 0-based index of the current section (for refMoments) */
  sectionIndex: z.number().min(0).optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type DiscoverSectionMomentRequestBody = z.infer<typeof discoverSectionMomentRequestSchema>;

// ============================================
// DISCOVER MOMENT IMAGE ELEMENTS REQUEST SCHEMA
// ============================================

export const discoverMomentImageElementsRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  imageStoragePath: z.string().min(1, 'Image storage path is required'),
  /** Target location to compare against to find NEW elements */
  targetLocation: sceneLocationSchema.optional(),
  /** Current dynamic elements to ignore */
  currentSceneElements: z.array(sceneElementSchema).optional(),
  /** Story language — elements will be named/described in this language */
  bookLanguage: z.enum(['de', 'en']).optional(),
  /** Camera perspective used when generating this image — used to translate image positions to room-space coordinates */
  cameraPerspective: z.string().optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type DiscoverMomentImageElementsRequestBody = z.infer<typeof discoverMomentImageElementsRequestSchema>;

// ============================================
// REASSIGN MOMENT LOCATION REQUEST SCHEMA
// ============================================

/**
 * Schema for reassigning a moment to a different location (camera position).
 * The LLM analyzes whether the moment's implied viewpoint matches the current
 * location's camera position and suggests a better alternative.
 */
export const reassignMomentLocationRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sectionId: z.string().min(1, 'Section ID is required'),
  /** The moment to analyze */
  moment: z.object({
    id: z.string().min(1, 'Moment ID is required'),
    title: z.string().min(1),
    description: z.string().min(1),
    cameraPerspective: z.string().optional(),
    mood: z.string().optional(),
  }),
  /** Current location assigned to this moment */
  currentLocation: sceneLocationSchema,
  /** All available locations for potential reassignment */
  availableLocations: z.array(sceneLocationSchema),
  /** Section content for narrative context */
  sectionContent: z.string().min(1, 'Section content is required'),
  /** Story title */
  storyTitle: z.string().min(1, 'Story title is required'),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type ReassignMomentLocationRequestBody = z.infer<typeof reassignMomentLocationRequestSchema>;

// ============================================
// GENERATE MOMENT IMAGE PROMPT REQUEST SCHEMA
// ============================================

/**
 * Character with visual description for prompt generation
 */
const characterForPromptSchema = z.object({
  name: z.string().min(1, 'Character name is required'),
  visualDescription: z.string().min(1, 'Visual description is required'),
  bodyType: z.string().optional(),
  heightCategory: z.enum(['very-short', 'short', 'average', 'tall', 'very-tall']).optional(),
});

/**
 * Schema for generating optimized moment image prompts.
 * Transforms extracted moment data into narrative TTI prompts.
 */
export const generateMomentImagePromptRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** The moment description from ExtractSectionMomentsUseCase */
  momentDescription: z.string().min(1, 'Moment description is required'),
  /** Key visual elements (optional) */
  visualElements: z.array(z.string()).optional(),
  /** Structured dynamic elements specific to this moment (optional) */
  sceneElements: z.array(z.object({
    name: z.string(),
    visualDescription: z.string(),
    category: z.enum(['character', 'object', 'environment', 'lighting', 'texture'])
  })).optional(),
  /** Structured scene location (stage/background) including persistent elements (optional) */
  sceneLocation: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    persistentElements: z.array(z.object({
      name: z.string(),
      visualDescription: z.string(),
      category: z.enum(['character', 'object', 'environment', 'lighting', 'texture'])
    })).optional()
  }).optional(),
  /** Camera angle or viewpoint definition */
  cameraPerspective: z.string().optional(),
  /** Mood/atmosphere (optional) */
  mood: z.string().optional(),
  /** Characters with their visual descriptions */
  characters: z.array(characterForPromptSchema),
  /** Story title for context (optional) */
  storyTitle: z.string().optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type GenerateMomentImagePromptRequestBody = z.infer<typeof generateMomentImagePromptRequestSchema>;

// ============================================
// GENERATE CHARACTER IMAGE PROMPT REQUEST SCHEMA
// ============================================

/**
 * Schema for generating optimized character image prompts via LLM.
 * Transforms a character's visual description into a TTI-optimized portrait prompt.
 */
const characterVisualDetailsSchema = z.object({
  appearance: z.string().optional(),
  clothing: z.string().optional(),
  distinctiveFeatures: z.string().optional(),
  age: z.string().optional(),
  personality: z.string().optional(),
  bodyType: z.string().optional(),
  heightCategory: z.enum(['very-short', 'short', 'average', 'tall', 'very-tall']).optional(),
}).optional();

export const generateCharacterImagePromptRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** Character name */
  characterName: z.string().min(1, 'Character name is required'),
  /** Character visual description */
  visualDescription: z.string().min(1, 'Visual description is required'),
  /** Structured visual details from character extraction */
  details: characterVisualDetailsSchema,
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type GenerateCharacterImagePromptRequestBody = z.infer<typeof generateCharacterImagePromptRequestSchema>;

// ============================================
// CREATE IMAGE VARIANT REQUEST SCHEMA
// ============================================

/**
 * Schema for creating an image variant from an existing moment image.
 * The user provides an edit prompt and selects a source image.
 * The TTI model generates a variation using the source as reference.
 */
export const createImageVariantRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sectionId: z.string().uuid('Valid section ID is required'),
  momentId: z.string().uuid('Valid moment ID is required'),
  /** User-provided prompt describing the desired variation (e.g., "make the boy look angry") */
  variationPrompt: z.string().min(1, 'Variation prompt is required').max(2000, 'Variation prompt too long'),
  /** Storage path of the source image to create a variant from */
  sourceImageStoragePath: z.string().min(1, 'Source image storage path is required'),
  /** Aspect ratio for the variant (inherits from source if not provided) */
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  /** Optional: TTI model name from cfg_models (e.g., 'gemini-3.1-flash-image') */
  ttiModel: z.string().optional(),
  /** Optional: Storage path of a context reference image (e.g., another moment image for visual inspiration) */
  contextRefStoragePath: z.string().min(1).optional(),
  /** Optional: User-provided prompt describing what to use from the context reference image */
  contextRefPrompt: z.string().min(1).max(2000).optional(),
});

export type CreateImageVariantRequestBody = z.infer<typeof createImageVariantRequestSchema>;

// ============================================
// CREATE CHARACTER IMAGE VARIANT REQUEST SCHEMA
// ============================================

/**
 * Schema for creating an image variant from an existing character reference image.
 * Same concept as moment image variants but for character illustrations.
 */
export const createCharacterImageVariantRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  characterId: z.string().min(1, 'Character ID is required'),
  /** User-provided prompt describing the desired variation */
  variationPrompt: z.string().min(1, 'Variation prompt is required').max(2000, 'Variation prompt too long'),
  /** Storage path of the source image to create a variant from */
  sourceImageStoragePath: z.string().min(1, 'Source image storage path is required'),
  /**
   * Optional variant ID — which character variant this render belongs to.
   * When omitted, the render targets the character's `defaultRender`.
   * (Renamed from `outfitId` when character variants were introduced.)
   */
  variantId: z.string().optional(),
  /** Aspect ratio for the variant */
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  /** Optional: TTI model name */
  ttiModel: z.string().optional(),
});

export type CreateCharacterImageVariantRequestBody = z.infer<typeof createCharacterImageVariantRequestSchema>;

// ============================================
// CREATE IMAGE MASKING REQUEST SCHEMA
// ============================================

/**
 * Schema for creating an inpainted image variant.
 * The user draws a mask over the source image and provides a prompt describing
 * what should appear in the masked area. Uses imagen-capability model exclusively.
 *
 * Note: maskBase64 is the user-drawn mask — white = regenerate, black = preserve.
 */
export const createImageMaskingRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  sectionId: z.string().uuid('Valid section ID is required'),
  momentId: z.string().uuid('Valid moment ID is required'),
  /** Storage path of the source image to mask */
  sourceImageStoragePath: z.string().min(1, 'Source image storage path is required'),
  /** Base64-encoded mask image (white = regenerate, black = preserve) */
  maskBase64: z.string().min(1, 'Mask image data is required'),
  /** MIME type of the mask image (typically image/png) */
  maskMimeType: z.string().default('image/png'),
  /** Prompt describing what to generate in the masked area (optional for inpainting-remove) */
  maskingPrompt: z.string().max(2000, 'Masking prompt too long').default(''),
  /** Edit operation to perform on the masked region */
  editMode: z.enum(['inpainting-insert', 'inpainting-remove', 'background-swap', 'outpainting']).default('inpainting-insert'),
  /** Aspect ratio for the result (inherits from source if not provided) */
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  /**
   * Optional mask dilation (0.0–1.0) to smooth jagged edges from hand-drawn masks.
   * Defaults to 0.01 in middleware.
   */
  maskDilation: z.number().min(0).max(1).optional(),
  /** Optional: TTI model name from cfg_models (must have imageEditing: true capability) */
  ttiModel: z.string().optional(),
});

export type CreateImageMaskingRequestBody = z.infer<typeof createImageMaskingRequestSchema>;

// ============================================
// INTERPOLATE PROMPTS REQUEST SCHEMA
// ============================================

/**
 * Schema for generating intermediate animation prompts between start and end states.
 * The LLM generates N-1 intermediate prompts for smooth visual transitions.
 */
export const interpolatePromptsRequestSchema = z.object({
  startPrompt: z.string().min(1, 'Start prompt is required').max(2000, 'Start prompt too long'),
  endPrompt: z.string().min(1, 'End prompt is required').max(2000, 'End prompt too long'),
  numberOfImages: z.number().int().min(2, 'At least 2 images required').max(4, 'Maximum 4 images'),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
  bookId: z.string().uuid().optional(),
});

export type InterpolatePromptsRequestBody = z.infer<typeof interpolatePromptsRequestSchema>;

// ============================================
// DESCRIBE IMAGE REQUEST SCHEMA
// ============================================

/**
 * Schema for describing an image via Vision-LLM.
 * The server loads the image from storage (GDrive/Supabase) and sends it to the LLM.
 */
export const describeImageRequestSchema = z.object({
  imageStoragePath: z.string().min(1, 'Image storage path is required'),
  bookId: z.string().uuid('Valid book ID is required'),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type DescribeImageRequestBody = z.infer<typeof describeImageRequestSchema>;

// ============================================
// ANALYZE MOMENT REFERENCE IMAGE REQUEST SCHEMA
// ============================================

/**
 * Schema for analyzing a moment reference image via Vision-LLM.
 * The server loads the image from storage and compares it with the target moment
 * to identify shared visual elements for cross-moment consistency.
 */
export const analyzeMomentRefRequestSchema = z.object({
  /** Storage path of the reference image */
  imageStoragePath: z.string().min(1, 'Image storage path is required'),
  /** Moment ID of the reference image source */
  sourceMomentId: z.string().uuid('Valid source moment ID is required'),
  bookId: z.string().uuid('Valid book ID is required'),
  /** Description of the TARGET moment (the new image being generated) */
  targetMomentDescription: z.string().min(1, 'Target moment description is required'),
  /** Characters present in the target moment (for overlap detection) */
  targetCharacters: z.array(z.object({
    name: z.string().min(1),
    visualDescription: z.string().min(1),
  })).optional(),
  /** The location/setting where the target scene takes place (for background consistency) */
  targetLocation: sceneLocationSchema.optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type AnalyzeMomentRefRequestBody = z.infer<typeof analyzeMomentRefRequestSchema>;

// ============================================
// COMPOSE MOMENT REF PROMPT REQUEST SCHEMA
// ============================================

/**
 * Visual element from moment reference analysis (for compose prompt)
 */
const momentRefVisualElementSchema = z.object({
  name: z.string().min(1, 'Element name is required'),
  visualDescription: z.string().min(1, 'Visual description is required'),
  category: z.enum(['character', 'object', 'environment', 'lighting', 'texture']),
  isShared: z.boolean(),
  matchReasoning: z.string().optional(),
  isStageLayerElement: z.boolean().optional(),
});

/**
 * Schema for composing an intelligent TTI prompt with reference image elements.
 * Replaces the crude concatenation approach when a ref image is used.
 */
export const composeMomentRefPromptRequestSchema = z.object({
  bookId: z.string().uuid('Valid book ID is required'),
  /** Full section/chapter text for context */
  sectionText: z.string().min(1, 'Section text is required'),
  /** The moment description to illustrate */
  momentDescription: z.string().min(1, 'Moment description is required'),
  /** Visual elements selected for TRANSFER from the reference image */
  selectedElements: z.array(momentRefVisualElementSchema),
  /** Visual elements to EXCLUDE from the reference image */
  deselectedElements: z.array(momentRefVisualElementSchema),
  /** Characters with their visual descriptions */
  characters: z.array(characterForPromptSchema),
  /** Key visual elements (optional) */
  visualElements: z.array(z.string()).optional(),
  /** Structured scene location (stage/background) including persistent elements (optional) */
  sceneLocation: sceneLocationSchema.optional(),
  /** Camera angle or viewpoint definition */
  cameraPerspective: z.string().optional(),
  /** Mood/atmosphere (optional) */
  mood: z.string().optional(),
  /** Story title for context (optional) */
  storyTitle: z.string().optional(),
  model: z.string().optional(),
  temperaturePreset: z.enum(['balanced', 'creative', 'wild']).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium']).optional(),
});

export type ComposeMomentRefPromptRequestBody = z.infer<typeof composeMomentRefPromptRequestSchema>;

// ============================================
// GENERATION PREVIEW QUERY SCHEMA
// ============================================

/**
 * GET /api/exports/generation-preview
 *
 * Discriminated union via `useCase`. Returns everything the preview UI needs
 * to display what would be sent to the TTI model for a given generation.
 */
export const generationPreviewQuerySchema = z.discriminatedUnion('useCase', [
  z.object({
    useCase: z.literal('character-generate'),
    bookId: z.string().uuid('Valid book ID is required'),
    characterId: z.string().min(1),
    /** Target variant for this render (undefined = defaultRender). */
    variantId: z.string().optional(),
    // User-picked identity ref from CharacterIdentityPickerModal. Takes precedence
    // over existing render image.storagePath (which is empty for newly-created variants).
    identityRefStoragePath: z.string().optional(),
  }),
  z.object({
    useCase: z.literal('character-variant'),
    bookId: z.string().uuid('Valid book ID is required'),
    characterId: z.string().min(1),
    sourceImageStoragePath: z.string().min(1),
    variationPrompt: z.string().min(1),
    /** Which variant's render the generated image belongs to. */
    variantId: z.string().optional(),
  }),
  z.object({
    useCase: z.literal('moment-generate'),
    bookId: z.string().uuid('Valid book ID is required'),
    sectionId: z.string().min(1),
    momentId: z.string().min(1),
    // JSON-encoded string[] of storage paths for user-selected scene refs.
    // When provided (even as "[]"), replaces moment.refMoments in the preview.
    sceneRefStoragePaths: z
      .string()
      .optional()
      .transform((val) => (val !== undefined ? (JSON.parse(val) as string[]) : undefined)),
  }),
  z.object({
    useCase: z.literal('moment-variant'),
    bookId: z.string().uuid('Valid book ID is required'),
    sectionId: z.string().min(1),
    momentId: z.string().min(1),
    sourceImageStoragePath: z.string().min(1),
    variationPrompt: z.string().min(1),
    contextImageStoragePath: z.string().optional(),
  }),
]);

export type GenerationPreviewQuery = z.infer<typeof generationPreviewQuerySchema>;

/** Character visual details fed into the prompt/generation pipeline */
export interface GenerationPreviewCharacterDetails {
  appearance?: string;
  clothing?: string;
  distinctiveFeatures?: string;
  age?: string;
  personality?: string;
  bodyType?: string;
  heightCategory?: string;
}

export interface GenerationPreviewRefImage {
  storagePath: string;
  imageUrl: string;
  name?: string;
  label?: string;
}

/** Structured scene element that was or would be fed to the LLM. */
export interface GenerationPreviewSceneElement {
  name: string;
  visualDescription: string;
  category: string;
}

/** Scene location (stage/background) with persistent elements. */
export interface GenerationPreviewSceneLocation {
  name: string;
  description: string;
  persistentElements?: GenerationPreviewSceneElement[];
}

/** Full input set for a character image generation (direct + indirect). */
export interface CharacterGenerateInputs {
  characterName: string;
  /**
   * Variant id of the render target. Empty string when generating the
   * character's defaultRender (no variant active). Use `variantName` for UI
   * labels — "Default" when no variant is in effect.
   */
  variantId: string;
  variantName: string;
  detailsReviewed: boolean;
  /** Visual description that feeds the LLM prompt (English preferred). */
  visualDescription: string;
  /** Structured details fed into prompt generation. */
  details?: GenerationPreviewCharacterDetails;
}

/** Full input set for a moment image generation (direct + indirect). */
export interface MomentGenerateInputs {
  momentTitle: string;
  momentDescription: string;
  visualElements?: string[];
  mood?: string;
  cameraPerspective?: string;
  sceneLocation?: GenerationPreviewSceneLocation;
  sceneElements?: GenerationPreviewSceneElement[];
  /** Names of characters present in this moment (refs rendered separately). */
  characterNames: string[];
}

/**
 * Prompt status: either a cached optimized prompt (reused on regeneration,
 * no LLM call) or pending (will be generated from the inputs above on generation).
 */
export type GenerationPreviewPromptStatus =
  | { status: 'cached'; value: string }
  | { status: 'pending' };

export type GenerationPreviewResponse =
  | {
      useCase: 'character-generate';
      prompt: GenerationPreviewPromptStatus;
      /**
       * Full prompt that will actually be sent to the TTI — reflects the
       * identity-reference wrapper applied at generate time when identityRef
       * is present. Null when the base prompt is still pending (no cache yet).
       */
      finalPrompt: string | null;
      inputs: CharacterGenerateInputs;
      identityRef: GenerationPreviewRefImage | null;
      styleRefs: GenerationPreviewRefImage[];
    }
  | {
      useCase: 'character-variant';
      variationPrompt: string;
      finalPrompt: string;
      sourceImage: GenerationPreviewRefImage;
      /**
       * Minimal orientation context — variants do NOT feed structured details
       * or visual descriptions to the TTI, the source image is the visual truth.
       */
      context: { characterName: string; variantName?: string };
    }
  | {
      useCase: 'moment-generate';
      prompt: GenerationPreviewPromptStatus;
      inputs: MomentGenerateInputs;
      characterRefs: GenerationPreviewRefImage[];
      styleRef: GenerationPreviewRefImage | null;
      sceneRefs: GenerationPreviewRefImage[];
    }
  | {
      useCase: 'moment-variant';
      variationPrompt: string;
      finalPrompt: string;
      sourceImage: GenerationPreviewRefImage;
      contextRef: GenerationPreviewRefImage | null;
      /**
       * Minimal orientation context — variants do NOT feed moment metadata
       * (mood, camera, scene, elements) to the TTI, the source image is the
       * visual truth.
       */
      context: { momentTitle: string };
    };
