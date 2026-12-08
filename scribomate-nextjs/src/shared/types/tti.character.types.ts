/**
 * TTI Character Types
 *
 * Character visual details, images, and outfit structures for illustration generation.
 * No internal TTI domain dependencies.
 *
 * @see tti.types.ts for root container types (IllustrationData)
 */

// ============================================
// CHARACTER EXTRACTION MODE
// ============================================

/**
 * Extraction mode for character visual extraction.
 *
 * - 'protagonist-plus': Extract protagonist + optional sidekick (max 2 characters)
 * - 'all-characters': Extract all important characters (max 5 characters)
 */
export type CharacterExtractionMode = 'protagonist-plus' | 'all-characters';

// ============================================
// CHARACTER VISUAL DETAILS TYPES
// ============================================

/** Height category for relative sizing in multi-character scenes */
export type HeightCategory = 'very-short' | 'short' | 'average' | 'tall' | 'very-tall';

/**
 * Structured visual details for a character.
 * Used for both protagonist (Story Spark) and multi-character (Whiteboard/Book Creator).
 */
export interface CharacterVisualDetails {
  /** Physical features: hair, eyes, skin, build */
  appearance?: string;
  /** What they typically wear */
  clothing?: string;
  /** Unique visual identifiers (accessories, marks, etc.) */
  distinctiveFeatures?: string;
  /** Apparent age description */
  age?: string;
  /** Visual personality cues (posture, expression tendencies) */
  personality?: string;
  /** Body type / stature description (e.g. "petite and slender", "stocky and broad-shouldered") */
  bodyType?: string;
  /** Relative height category for proportion-aware multi-character scenes */
  heightCategory?: HeightCategory;
}

// ============================================
// ILLUSTRATION CHARACTER TYPES
// ============================================

/**
 * Generated image data for a character.
 * Stored after successful TTI generation.
 */
export interface CharacterImage {
  /** Storage path in Supabase bucket (userId/bookId/characters/characterId.png) */
  storagePath: string;
  /** Signed URL (expires, needs refresh) */
  imageUrl: string;
  /** Actual TTI prompt used for generation */
  prompt: string;
  /** ISO timestamp of generation */
  generatedAt: string;
}

/**
 * A single character image entry stored at entity level.
 * Extends CharacterImage with optimizedPrompt for reuse across books.
 */
export interface EntityCharacterImage extends CharacterImage {
  /** Optimized TTI prompt (reused on regeneration to save credits) */
  optimizedPrompt?: string;
}

/**
 * Image data stored on cnt_entities.image_data JSONB column.
 * Shared across all books/episodes in a series.
 */
export interface EntityImageData {
  /** All generated images (history) */
  images: EntityCharacterImage[];
  /** Index into images[] for the currently active/default image */
  activeImageIndex: number;
}

/**
 * A named character-variant — e.g. "Kind-Max", "Ritter-Max", "Pyjama-Max".
 *
 * Variants are canonical character data: their **definitions** live on
 * `cnt_book_entities.variants[]` (book-scope). Their **rendering artefacts**
 * (generated image, TTI prompt, detailsReviewed flag) live separately on
 * `book_data.illustration.characters[i].variantRenders[variantId]` so one
 * variant can render differently per book without fighting over the canonical
 * variant description.
 *
 * @see VariantRender — the rendering-artefact counterpart that lives per book
 * Replaces the former `CharacterOutfit`, which conflated variant definition
 * with rendering artefacts in a single overlay.
 */
export interface CharacterVariant {
  /** Unique variant identifier (UUID). Stable; used as key in `variantRenders`. */
  id: string;
  /** Human-readable name for UI (e.g., "Winter", "Pyjama", "Kind-Max"). */
  name: string;
  /**
   * Variant-scoped appearance overrides. Merged on top of
   * `cnt_book_entities.overrides` (L2) and `cnt_entities.data` (L1) when the
   * variant is active for rendering. Omit any field to inherit from lower
   * layers.
   */
  details?: CharacterVisualDetails;
  /**
   * Variant-specific TTI prompt text (in book language). Used by the
   * character-image generator when this variant is the target; defaults to
   * the character's default visualDescription when absent.
   */
  visualDescriptionPrompt?: string;
  /** English translation of `visualDescriptionPrompt` for TTI models. */
  visualDescriptionPromptEnglish?: string;
  /**
   * Reserved slot — variant-specific voice override for TTS. Reserved but
   * **not consumed** by the cast UseCase yet. Planned: the cast UseCase
   * reads this before falling back to the character-level pool selection,
   * and the section-segment editor attaches a variantId to dialog turns so
   * a flashback segment can speak with the "Kind-Max" (child Max) voice
   * instead of the default "Erwachsener-Max" (adult Max) voice.
   *
   * Shape is intentionally minimal right now — extensions (e.g. pitch hint,
   * speaking-rate override) can be added without breaking the slot.
   */
  voiceOverride?: {
    /** Gemini voice ID from `GEMINI_VOICES` constants. */
    voice: string;
    /**
     * Optional free-form direction passed through to the TTS style prompt
     * for this variant (e.g. "kindliche, schüchterne Stimme" — "childlike, shy voice").
     */
    stylePromptHint?: string;
  };
}

/**
 * Per-book rendering artefacts for a specific character variant (or for the
 * default look when no variant is active).
 *
 * Lives at `book_data.illustration.characters[i].variantRenders[variantId]`
 * for variant-specific renders, or at `book_data.illustration.characters[i]
 * .defaultRender` when the character has no active variant (base entity is
 * rendered directly).
 *
 * Replaces the rendering fields (`image`, `optimizedPrompt`,
 * `visualDescription`, `detailsReviewed`) that used to live inline on
 * `CharacterOutfit`. Separation enables variant definitions to be shared
 * or promoted across books later without losing book-specific images.
 */
export interface VariantRender {
  /** Active generated image for this render (localized signed URL + metadata). */
  image?: CharacterImage;
  /** Localized TTI prompt text actually used to generate `image`. */
  visualDescription?: string;
  /** English TTI prompt text (Imagen/Vertex models prefer English). */
  visualDescriptionEnglish?: string;
  /** LLM-optimized prompt from the preprocessing step, cached for regen. */
  optimizedPrompt?: string;
  /**
   * For variant renders only: whether the user confirmed the copied details
   * before the first image was generated. Default renders skip this flow
   * (always implicitly reviewed). Undefined = not applicable.
   */
  detailsReviewed?: boolean;
  /** Storage path of an identity-reference image used for subsequent gens. */
  referenceImagePath?: string;
}

/**
 * A character prepared for illustration — the rendering overlay that lives
 * at `book_data.illustration.characters[i]`.
 *
 * This is strictly **rendering-only**: canonical character identity
 * lives on `cnt_entities` (L1) with book-scoped overrides on
 * `cnt_book_entities.overrides` (L2) and book-scoped variant definitions on
 * `cnt_book_entities.variants[]`. The overlay below is the mapping from
 * (character-entity, variant) → generated image/prompt.
 *
 * `outfits[]`, `activeOutfitId`, and the previously deprecated top-level
 * `image`/`visualDescription`/`optimizedPrompt`/`details`/`name`/
 * `gender`/`species` fields have been removed.
 *
 * Layer model: see docs/CHARACTER-DATA-MODEL.md.
 */
export interface IllustrationCharacter {
  /** Stable overlay UUID — historically the character-generator's own ID. */
  id: string;
  /**
   * Entity ID in `cnt_entities`. Required for every entity-backed character —
   * a backfill migration populated this for every legacy overlay.
   */
  entityId?: string;
  /** Source workflow that created this overlay. */
  source: 'mira-cards' | 'whiteboard' | 'book-creator';
  /**
   * Rendering artefacts for the character when **no variant is active**
   * (i.e. the user renders the canonical base character — entity + overrides
   * merged). Undefined until the first default image has been generated.
   */
  defaultRender?: VariantRender;
  /**
   * ID of the currently active variant. When set, the render pipeline reads
   * `variantRenders[activeVariantId]`; when undefined, the pipeline reads
   * `defaultRender`. IDs reference `cnt_book_entities.variants[].id` for
   * this (book, entity) pair.
   */
  activeVariantId?: string;
  /**
   * Per-variant rendering artefacts. Keyed by the variant's ID from
   * `cnt_book_entities.variants[]`. A variant can exist in the variants
   * definition without yet having a render here (no image generated yet).
   */
  variantRenders?: Record<string, VariantRender>;
}
