/**
 * Entity schemas — Zod validation for cnt_entities.data JSONB.
 *
 * IMPORTANT: Import directly from this file, not via `@/lib/api` barrel.
 * The barrel cascades test re-runs to ~957 tests on any schema change
 * (an ESLint rule in `eslint.config.mjs` enforces direct imports).
 */

import { z } from 'zod';

/**
 * Strict gender enum for character entities.
 *
 * `unknown` is the safe default — Cast-UseCase falls back to LLM inference
 * from traits/description when gender is `unknown` or `nonbinary`. Voice
 * pools (`MALE_VOICES` / `FEMALE_VOICES`) constrain Cast only for `male` /
 * `female`.
 */
export const genderEnum = z.enum(['male', 'female', 'nonbinary', 'unknown']);
export type Gender = z.infer<typeof genderEnum>;

/**
 * Coerces loose gender strings (freetext, legacy concept data) onto the
 * strict `Gender` enum. Returns `undefined` for unrecognisable input so
 * callers can decide between keeping the field unset and defaulting to
 * `'unknown'`.
 *
 * Accepted aliases: `m`, `männlich` → male; `f`, `weiblich` → female;
 * `non-binary`, `nonbinary`, `enby` → nonbinary.
 */
export function coerceGender(raw: unknown): Gender | undefined {
  if (typeof raw !== 'string') return undefined;
  const n = raw.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (n === 'male' || n === 'm' || n === 'mnnlich') return 'male';
  if (n === 'female' || n === 'f' || n === 'weiblich') return 'female';
  if (n === 'nonbinary' || n === 'enby') return 'nonbinary';
  if (n === 'unknown' || n === '') return 'unknown';
  return undefined;
}

const characterRelationshipsSchema = z
  .object({
    family: z.string().optional(),
    friends: z.string().optional(),
    rivals: z.string().optional(),
  })
  .passthrough();

// ============================================
// PERSONA / VISUAL SUB-OBJECTS (Schema-Split)
// ============================================

/**
 * Tracks which writer produced the data in a persona/visual sub-object.
 * Used by the write policy to decide whether a re-run should overwrite
 * (extract-* re-run = explicit override) or skip (`manual` writer protected
 * unless user confirms).
 *
 * `legacy-migration` marks data that was lifted from the flat top-level
 * fields by the schema-split migration; treat it as best-effort —
 * class-B books (visual content under `traits`) can carry contaminated
 * data that the user must regenerate via the sidepanel re-init buttons.
 */
const personaSourceUseCaseEnum = z.enum([
  'extract-character-persona',
  'manual',
  'legacy-migration',
]);
const visualSourceUseCaseEnum = z.enum([
  'extract-character-visual',
  'manual',
  'legacy-migration',
]);

/**
 * Persona domain — narrative/vocal-tonal cues in the book's language.
 *
 * Read by the voice pipeline (cast, voice-phrase) and section writing
 * (whiteboardSectionWritingPhase — passed as CharacterDetail[] directly).
 *
 * Written by `extract-character-persona.usecase` at book-init time
 * (whiteboardStoryPhase + Story-Spark pipeline). The Visual-UseCase
 * MUST NEVER write here.
 */
export const characterPersonaSchema = z
  .object({
    /** Vocal-tonal personality keywords ("gerissen", "mutig" — "cunning", "brave"). In the book's language. */
    traits: z.array(z.string()).default([]),
    /** 1-sentence prose hint for voice style ("lebhaft, spitzbübisch" — "lively, mischievous"). */
    speakingStyle: z.string().optional(),
    sourceUseCase: personaSourceUseCaseEnum.optional(),
    /** ISO-8601 of the last write. */
    updatedAt: z.string().optional(),
  })
  .passthrough();

export type CharacterPersona = z.infer<typeof characterPersonaSchema>;

/**
 * Visual domain — image-generation cues, prompt-optimised. May be English
 * (visualDescriptionPromptEnglish) or in the book's language depending on field.
 *
 * Read by the illustration pipeline and the CharacterMetadataModal "Aussehen"
 * ("appearance") tab.
 *
 * Written by `extract-character-visual.usecase` (= the existing
 * ExtractCharactersUnifiedUseCase) at advanced-mode-click time. The
 * Persona-UseCase MUST NEVER write here.
 */
export const characterVisualSchema = z
  .object({
    appearance: z.string().optional(),
    bodyType: z.string().optional(),
    clothing: z.string().optional(),
    distinctiveFeatures: z.string().optional(),
    heightCategory: z.string().optional(),
    /** Prose-form TTI prompt seed in the book's language. */
    visualDescriptionPrompt: z.string().optional(),
    /** English TTI prompt — Imagen/Vertex models prefer English input. */
    visualDescriptionPromptEnglish: z.string().optional(),
    sourceUseCase: visualSourceUseCaseEnum.optional(),
    /** ISO-8601 of the last write. */
    updatedAt: z.string().optional(),
  })
  .passthrough();

export type CharacterVisual = z.infer<typeof characterVisualSchema>;

/**
 * Canonical shape for `cnt_entities.data` when `entity_type = 'character'`.
 *
 * Single Source of Truth for character data. Identity fields are flat,
 * the persona and visual domains live in nested sub-objects (schema split).
 *
 * Marked `passthrough()` so we don't lose unknown legacy fields on roundtrip.
 * The schema-split migration (`character_data_schema_split.sql`) removes
 * the deprecated top-level fields (`traits`, `appearance`, `clothing`, …)
 * and lifts them into `persona.*` / `visual.*`. The Reader
 * (`mapEntitiesToCharacterDetails`) reads ONLY from the sub-objects —
 * any leftover top-level field in passthrough is silently ignored.
 */
export const characterEntityDataSchema = z
  .object({
    // ===== Identity (flat, shared, book language) =====
    gender: genderEnum.default('unknown'),
    species: z.string().optional(),
    age: z.string().optional(),
    role: z.string().optional(),
    description: z.string().optional(),
    isProtagonist: z.boolean().optional(),

    // ===== Persona / Visual sub-objects =====
    persona: characterPersonaSchema.optional(),
    visual: characterVisualSchema.optional(),

    // ===== Book-Creator-Legacy fields (preserved by passthrough) =====
    // These are not part of the persona/visual split — they're separate
    // wizard-only fields that the Book-Creator collects. Reader does not
    // surface them in CharacterDetail; consumers that need them go through
    // the entity directly.
    strengths: z.array(z.string()).optional(),
    weaknesses: z.array(z.string()).optional(),
    selfImage: z.string().optional(),
    relationships: characterRelationshipsSchema.optional(),
    specialty: z.string().optional(),

    // ===== Internal =====
    legacyId: z.string().optional(),
    _compression: z.unknown().optional(),
  })
  .passthrough();

export type CharacterEntityData = z.infer<typeof characterEntityDataSchema>;

/**
 * Partial shape used by the `PATCH /api/books/[bookId]/characters/[entityId]/base`
 * route — updates the world-global character entity (`cnt_entities.data`).
 *
 * All fields optional. Merge strategy: shallow-merge onto existing `data`
 * (absent keys preserved). To delete a field, pass an empty string for
 * strings, an empty array for arrays, or `null` — the route normalises these
 * into "remove key" before the repo write.
 *
 * Canonical write path for character metadata.
 */
export const characterBasePatchSchema = characterEntityDataSchema.partial();
export type CharacterBasePatch = z.infer<typeof characterBasePatchSchema>;

/**
 * Partial shape used by the `PATCH /api/books/[bookId]/characters/[entityId]/book-override`
 * route — writes book-scoped overrides into `cnt_book_entities.overrides`.
 *
 * Same shape as the base, but semantically this layer OVERRIDES the entity
 * when read via `loadBookCharacterDetails`. Passing a field with an empty
 * value (empty string / empty array / null) removes the override so the
 * entity base shines through again.
 *
 * Book-scoped override layer for spin-offs/flashbacks.
 */
export const characterOverridePatchSchema = characterEntityDataSchema.partial();
export type CharacterOverridePatch = z.infer<typeof characterOverridePatchSchema>;

// ============================================
// CHARACTER VARIANT SCHEMA
// ============================================

/**
 * Book-scoped character variant definition. Stored as elements of
 * `cnt_book_entities.variants[]` — one entry per (book, entity, variant).
 *
 * A variant is a named appearance-mode of a character ("Kind-Max",
 * "Ritter-Max", "Pyjama-Max" — child, knight and pyjama Max). Its `details`
 * overlay the entity base and
 * book-override layers when the variant is active for rendering.
 *
 * Rendering artefacts (generated image, TTI prompt, detailsReviewed flag)
 * live separately on `book_data.illustration.characters[i].variantRenders[id]`
 * so the canonical variant definition stays clean of book-specific image
 * URLs.
 */
export const characterVariantSchema = z.object({
  /** Stable UUID. Generated client-side on create; never changes. */
  id: z.string().uuid(),
  /** Human-readable name (required, non-empty). */
  name: z.string().min(1),
  /**
   * Variant-scoped appearance overrides. Every field optional — omitted
   * fields inherit from `cnt_book_entities.overrides` / `cnt_entities.data`.
   */
  details: characterEntityDataSchema.partial().optional(),
  /** Variant-specific TTI prompt text in the book's language. */
  visualDescriptionPrompt: z.string().optional(),
  /** English TTI prompt text (Imagen/Vertex models prefer English input). */
  visualDescriptionPromptEnglish: z.string().optional(),
  /**
   * Reserved slot — variant-specific voice override for TTS. Schema is
   * present now but the voice-cast UseCase does not read it yet; populate-safe
   * but not consumed.
   */
  voiceOverride: z
    .object({
      voice: z.string(),
      stylePromptHint: z.string().optional(),
    })
    .optional(),
});

export type CharacterVariant = z.infer<typeof characterVariantSchema>;

/**
 * Partial-variant shape used by the `PATCH /api/books/[bookId]/characters/
 * [entityId]/variants` route when updating an existing variant. All fields
 * optional; only supplied keys are merged onto the existing record. `id`
 * is required to address the target variant.
 */
export const characterVariantUpdateSchema = characterVariantSchema
  .partial()
  .extend({ id: z.string().uuid() });

export type CharacterVariantUpdate = z.infer<typeof characterVariantUpdateSchema>;
