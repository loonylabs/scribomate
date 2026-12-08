/**
 * Character — Persona-Extract Schemas
 *
 * Zod schemas for the schema-split Persona-extract pipeline. The Persona-
 * UseCase runs at book-init time (whiteboardStoryPhase + Story-Spark
 * pipeline) and writes ONLY into `cnt_entities.data.persona.*` and the
 * entity-root `description`. It must NEVER touch `data.visual.*` — that's
 * the Visual-extract pipeline's domain.
 *
 * IMPORTANT: Import directly from this file, not via `@/lib/api` barrel.
 *
 * @since Schema-Split (2026-05-05)
 */

import { z } from 'zod';
import { genderEnum } from './entity.schemas';

// ============================================================================
// Concept-shaped input characters (Whiteboard / Book-Creator-Wizard inputs)
// ============================================================================

const conceptCharacterShape = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  // Loose gender pre-extraction — the UseCase normalizes via coerceGender.
  gender: z.string().optional(),
  species: z.string().optional(),
  traits: z.array(z.string()).optional(),
  appearance: z.string().optional(),
  role: z.string().optional(),
}).passthrough();

// ============================================================================
// Request body — Initiate POST
// ============================================================================

export const extractCharacterPersonaRequestSchema = z.object({
  bookId: z.string().uuid(),
  bookLanguage: z.enum(['de', 'en']).optional(),
  /** Source workflow that initiated this extraction. */
  source: z.enum(['whiteboard', 'mira-cards', 'book-creator', 'manual-reinit']),
  /** Story title for prompt context. */
  storyTitle: z.string().optional(),
  /** Premise for prompt context. */
  premise: z.string().optional(),
  /** Section content (optional — may be empty if extract runs before sections exist). */
  sections: z
    .array(
      z.object({
        title: z.string().optional(),
        content: z.string().optional(),
      }),
    )
    .default([]),
  /** Whiteboard concept main character — optional context. */
  mainCharacter: conceptCharacterShape.optional(),
  /** Whiteboard concept supporting characters — optional context. */
  supportingCharacters: z.array(conceptCharacterShape).default([]),
  /** Book-Creator existing characters from the wizard. */
  existingCharacters: z.array(conceptCharacterShape).default([]),
  /** Whiteboard conversation excerpt — optional context. */
  conversationContext: z.string().optional(),
  /** Story-Spark child personalisation. */
  childName: z.string().optional(),
  childAge: z.number().int().optional(),
  model: z.string().optional(),
});

export type ExtractCharacterPersonaRequestBody = z.infer<typeof extractCharacterPersonaRequestSchema>;

// ============================================================================
// Prompt input (after buildPrompt transformation)
// ============================================================================

export interface ExtractCharacterPersonaPromptInput {
  storyTitle?: string;
  premise?: string;
  sections: Array<{ title?: string; content?: string }>;
  mainCharacter?: z.infer<typeof conceptCharacterShape>;
  supportingCharacters: Array<z.infer<typeof conceptCharacterShape>>;
  existingCharacters: Array<z.infer<typeof conceptCharacterShape>>;
  conversationContext?: string;
  childName?: string;
  childAge?: number;
  source: 'whiteboard' | 'mira-cards' | 'book-creator' | 'manual-reinit';
}

// ============================================================================
// LLM output schema — characters[]
// ============================================================================

const extractedPersonaCharacterSchema = z.object({
  /** Character name (required, used for upsert lookup). */
  name: z.string().min(1),
  /**
   * Rich Story-Domain prose seed in book-language. Used by Section-Writing
   * + general UI. NOT a visual prompt — that's data.visual.*.
   * 1-3 sentences, includes implicit visual hints in narrative form.
   */
  description: z.string().optional(),
  /** Persona-domain — vocal-tonal personality keywords. */
  traits: z.array(z.string()).default([]),
  /** Persona-domain — 1-sentence voice style hint. Optional. */
  speakingStyle: z.string().optional(),
  // Identity hints (write-if-leer in domainPersistence).
  gender: z.string().optional(),
  species: z.string().optional(),
  age: z.string().optional(),
  role: z.string().optional(),
  isProtagonist: z.boolean().optional(),
}).passthrough();

export const extractCharacterPersonaLLMResultSchema = z.object({
  characters: z.array(extractedPersonaCharacterSchema).min(1),
});

export type ExtractedPersonaCharacter = z.infer<typeof extractedPersonaCharacterSchema>;
export type ExtractCharacterPersonaLLMOutput = z.infer<typeof extractCharacterPersonaLLMResultSchema>;

// ============================================================================
// Response (returned by /initiate route on Cache-Hit / inline)
// ============================================================================

export const extractCharacterPersonaResponseSchema = z.object({
  characters: z.array(extractedPersonaCharacterSchema),
  upserted: z.number().int().nonnegative(),
});

export type ExtractCharacterPersonaResponse = z.infer<typeof extractCharacterPersonaResponseSchema>;

// Re-export gender enum for convenience.
export { genderEnum };
