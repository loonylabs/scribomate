/**
 * Multi-Voice V2 — Zod validation schemas.
 *
 * IMPORTANT: Import directly from this file, not via `@/lib/api` barrel.
 * The barrel cascades test re-runs to 900+ tests on any change.
 */

import { z } from 'zod';
import { DIALOG_LIMITS } from '@/lib/voice/constants';

// ---------------------------------------------------------------------------
// Primitive schemas
// ---------------------------------------------------------------------------

/**
 * Provider-agnostic voice identifier. Gemini single-voice uses bare names
 * ('Aoede'); ElevenLabs multi-voice uses opaque voice IDs. Open string (not a
 * closed enum) so both providers' ids validate.
 */
export const voiceIdSchema = z.string().min(1).max(100);

/**
 * Inline audio tag (ElevenLabs v3). Open string: v3 infers a wide,
 * contextually-appropriate vocabulary beyond any curated catalog.
 */
export const inlineAudioTagSchema = z.string().min(1).max(60);

/**
 * Vestigial scenic style prompt (legacy Gemini multi-voice). ElevenLabs v3 has
 * no per-segment style prompt — kept only as an OPTIONAL field on persisted
 * assignments for backward compat; the parser no longer emits it.
 */
export const stylePromptSchema = z
  .string()
  .min(1, 'Style prompt must not be empty')
  .max(DIALOG_LIMITS.MAX_PROMPT_BYTES_PER_SEGMENT, `Style prompt exceeds ${DIALOG_LIMITS.MAX_PROMPT_BYTES_PER_SEGMENT} chars`);

// ---------------------------------------------------------------------------
// Voice config schemas (per table)
// ---------------------------------------------------------------------------

export const adhocSpeakerEntrySchema = z.object({
  name: z.string().min(1).max(100),
  voiceName: voiceIdSchema,
  aliases: z.array(z.string().min(1).max(100)).optional(),
  reasoning: z.string().max(500).optional(),
  source: z.enum(['cast', 'manual']).optional(),
  /**
   * Marks the book's protagonist. When the section is narrated in the first
   * person ("Ich …"), the dialog parser attributes the narrative prose to this
   * character instead of "Narrator" — so the I-narrator and the protagonist's
   * dialog share one voice. Additive/optional (no MIN_CLIENT_VERSION bump).
   */
  isProtagonist: z.boolean().optional(),
});

export const bookVoiceConfigSchema = z.object({
  narrator: z.object({
    voiceName: voiceIdSchema,
    languageCode: z.string().optional(),
  }),
  adhocSpeakers: z.array(adhocSpeakerEntrySchema),
  updatedAt: z.string(),
});

export const containerVoiceConfigSchema = z.object({
  narratorDefault: z.object({ voiceName: voiceIdSchema }).optional(),
  characterDefaults: z
    .array(
      z.object({
        entityName: z.string().min(1).max(100),
        voiceName: voiceIdSchema,
      }),
    )
    .optional(),
  updatedAt: z.string(),
});

const voicePhraseLangMapSchema = z.object({
  de: z.string().max(120).optional(),
  en: z.string().max(120).optional(),
});

export const entityVoiceConfigSchema = z.object({
  voiceName: voiceIdSchema.optional(),
  updatedAt: z.string(),
  voicePhrase: voicePhraseLangMapSchema.optional(),
  voicePhraseGeneratedFrom: voicePhraseLangMapSchema.optional(),
});

// ---------------------------------------------------------------------------
// Voice assignments V2
// ---------------------------------------------------------------------------

export const voiceAssignmentTurnSchema = z.object({
  id: z.string().min(1),
  speaker: z.string().min(1).max(100),
  text: z.string().min(1),
  suggestedTags: z.array(inlineAudioTagSchema).optional(),
  /** Enriched synthesis rendering (verbatim text + inline v3 tags + emphasis). */
  ttsText: z.string().min(1).optional(),
  startOffset: z.number().int().min(0).optional(),
  endOffset: z.number().int().min(0).optional(),
  /** Auto-generated narrator turn filling an unassigned gap — skipped on reload. */
  implicit: z.boolean().optional(),
});

export const voiceAssignmentSegmentSchema = z.object({
  id: z.string().min(1),
  /** Vestigial (legacy Gemini). Optional — ElevenLabs v3 ignores it. */
  stylePrompt: stylePromptSchema.optional(),
  temperature: z.number().min(0).max(2).optional(),
  turns: z.array(voiceAssignmentTurnSchema).min(1),
});

export const voiceResolutionSourceEnum = z.enum([
  'narrator',
  'entity',
  'adhoc',
  'world',
  'series',
  'fallback',
]);

export const voiceAssignmentSpeakerSchema = z.object({
  speaker: z.string().min(1).max(100),
  voice: voiceIdSchema,
  source: voiceResolutionSourceEnum.optional(),
});

export const voiceAssignmentsV2Schema = z.object({
  version: z.literal(2),
  contentHash: z.string(),
  updatedAt: z.string(),
  /** Section-level default style prompt (optional for backward compat). */
  stylePrompt: stylePromptSchema.optional(),
  speakers: z.array(voiceAssignmentSpeakerSchema).min(1),
  segments: z.array(voiceAssignmentSegmentSchema).min(1),
  audioUrl: z.string().optional(),
  generatedAt: z.string().optional(),
});

// ---------------------------------------------------------------------------
// API request/response shapes
// ---------------------------------------------------------------------------

export const parseDialogRequestSchema = z.object({
  sectionId: z.string().uuid(),
  model: z.string().optional(),
});

/** LLM output shape — parsed from the parser UseCase response. */
export const parseDialogLLMResultSchema = z.object({
  speakers: z
    .array(
      z.object({
        speaker: z.string().min(1),
        isKnownEntity: z.boolean().optional().default(false),
      }),
    )
    .min(1),
  segments: z
    .array(
      z.object({
        turns: z
          .array(
            z.object({
              speaker: z.string().min(1),
              // Verbatim turn text — exact section substring (offset anchor).
              text: z.string().min(1),
              // Enriched rendering for ElevenLabs v3: verbatim text + inline
              // audio tags (+ emphasis). Synthesis prefers this over `text`.
              ttsText: z.string().min(1).optional(),
              // Curated tag list for UI badges (open vocabulary).
              suggestedTags: z.array(inlineAudioTagSchema).optional().default([]),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  warnings: z.array(z.string()).optional(),
});

export const dialogGenerateRequestSchema = z.object({
  sectionId: z.string().uuid(),
});

// ---------------------------------------------------------------------------
// Cast Book Characters route (book-level voice casting pre-step)
// ---------------------------------------------------------------------------

export const castCharactersRequestSchema = z.object({
  bookId: z.string().uuid(),
  model: z.string().optional(),
  /** When true, also overwrite entries with source='cast'. Manual entries are always preserved. */
  force: z.boolean().optional(),
});

/** LLM output shape — parsed from the casting UseCase response. */
export const castCharactersLLMResultSchema = z.object({
  narrator: z
    .object({
      voiceName: voiceIdSchema,
      reasoning: z.string().min(1).max(500),
    })
    .optional(),
  characters: z.array(
    z.object({
      name: z.string().min(1).max(100),
      aliases: z.array(z.string().min(1).max(100)).optional().default([]),
      voiceName: voiceIdSchema,
      reasoning: z.string().min(1).max(500),
    }),
  ),
});

// ---------------------------------------------------------------------------
// Extract Character Voice Phrase route (lazy pre-step before parse)
// ---------------------------------------------------------------------------

export const extractVoicePhraseRequestSchema = z.object({
  bookId: z.string().uuid(),
  model: z.string().optional(),
  /** When true, regenerate phrases for all characters even when cache is fresh. */
  force: z.boolean().optional(),
});

/**
 * Voice-phrase format constraint:
 * - Compact noun phrase (typically 2-6 words).
 * - Vocal-tonal, not visual-narrative.
 * - No character name, no punctuation, no leading article when avoidable.
 * - Locale-correct adjective agreement (the prompt instructs the model
 *   on the locale; we cap length at 60 chars to enforce compactness).
 */
export const voicePhraseSchema = z
  .string()
  .min(1, 'Voice phrase must not be empty')
  .max(60, 'Voice phrase must be a compact noun phrase (max 60 chars)');

/** LLM output shape — one entry per requested character. */
export const extractVoicePhraseLLMResultSchema = z.object({
  phrases: z
    .array(
      z.object({
        entityId: z.string().uuid(),
        phrase: voicePhraseSchema,
      }),
    )
    .min(0),
});
