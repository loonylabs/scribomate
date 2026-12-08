/**
 * Extract Characters Unified Prompts (Language-agnostic)
 *
 * Single prompt file for character visual extraction — all structured output in English.
 * Follows the same pattern as extract-section-moments.prompts.ts.
 *
 * The story content is provided in bookLanguage, but all JSON output fields
 * (visualDescription, details, etc.) are always in English for TTI compatibility.
 *
 * @module lib/ai/prompts/illustration/extract-characters-unified.prompts
 */

import type { CharacterExtractionMode } from '@/shared/types/tti.character.types';

/**
 * Mode-specific guidance for character extraction
 */
const MODE_GUIDANCE: Record<CharacterExtractionMode, string> = {
  'protagonist-plus': `
═══════════════════════════════════════════════════════════════════════════════
EXTRACTION MODE: PROTAGONIST + SIDEKICK
═══════════════════════════════════════════════════════════════════════════════

YOUR TASK:
- Identify the MAIN PROTAGONIST of the story
- If present, identify ONE important companion (sidekick, best friend, pet, etc.)
- Extract maximum 2 characters

PRIORITIZATION:
1. The main protagonist is ALWAYS the first character
2. The sidekick should have clear visual distinction
3. Ignore supporting characters, antagonists, and background characters

EXAMPLES OF SIDEKICKS:
- A loyal pet (dog, cat, dragon)
- The best friend
- A magical companion
- A family member who is often present
`,

  'all-characters': `
═══════════════════════════════════════════════════════════════════════════════
EXTRACTION MODE: ALL IMPORTANT CHARACTERS
═══════════════════════════════════════════════════════════════════════════════

YOUR TASK:
- Extract ALL visually distinguishable main characters
- Maximum 5 characters (prioritize by importance)
- Start with protagonist, then sort by relevance

PRIORITIZATION:
1. Main protagonist (always first)
2. Important supporting characters with their own story arcs
3. Recurring companions
4. Important antagonists (if visually relevant)

IGNORE:
- One-time supporting characters
- Characters that are mentioned but not described
- Groups of characters (e.g., "the villagers")
`,
};

/**
 * Core system message for character extraction.
 *
 * Schema-Split scope: this UseCase produces VISUAL-DOMAIN data only —
 * fields that drive image generation. Persona-domain content (vocal-tonal
 * personality keywords, speakingStyle) is the Persona-extract pipeline's
 * exclusive territory; do NOT emit personality cues here. The
 * Persona-extract has already populated `data.persona.*` at book-init
 * time — by the time this UseCase runs, the character has identity
 * (gender, species, age) and traits in book-language.
 */
const CORE_SYSTEM_MESSAGE = `You are a visual character designer, specialized in book illustrations.

Your task is to extract detailed VISUAL descriptions of characters from stories that can be used for AI image generation. These descriptions must enable consistent character representation across multiple illustrations.

IMPORTANT RULES:
1. Focus ONLY on visual details that can be illustrated
2. Be specific about physical appearance, clothing, and distinctive features
3. Visual personality cues (posture, expression, gait) belong inside the
   visualDescription / appearance / distinctiveFeatures fields where
   relevant — do NOT emit a separate "personality" field
4. Keep descriptions appropriate for the story's illustration style
5. Use simple, concrete visual language

DOMAIN BOUNDARY (CRITICAL):
Persona-domain content — abstract personality keywords ("brave",
"curious", "shy"), speakingStyle, vocal-tonal cues — has its own pipeline
and lives in cnt_entities.data.persona.*. This UseCase MUST NOT emit any
of those. Concrete VISUAL cues that incidentally communicate personality
(e.g. "rumpled fur", "wide curious eyes", "hunched shoulders") are fine
and belong inside visualDescription / appearance / distinctiveFeatures.

EXISTING CHARACTERS (CRITICAL — name + identity consistency):
The user message may include an "EXISTING CHARACTERS" block listing
characters that ALREADY EXIST in this book (created by an earlier
pipeline). For every such character, the block carries authoritative
identity fields (gender, species, role, isProtagonist) loaded from the
canonical entity store.

NAME RULE: When the story text describes a character that matches one
in that list, you MUST emit that character's EXACT existing name —
never a nickname, abbreviation, or descriptive variant. Examples:
  - existing "Die leuchtende Maus" + story mentions "Mausi" / "die kleine
    Maus" → emit name "Die leuchtende Maus"
  - existing "Krümel" + story mentions "die Maus" → emit name "Krümel"
Match by species + role + story context, not just by surface name.
A mismatch creates a duplicate entity and breaks the cast / voice / image
pipelines. Only emit a fresh name when the story introduces a character
that is genuinely NOT in the existing list.

IDENTITY RULE (CRITICAL — regression guard against gender-flip bug):
For every character that matches an existing-block entry, you MUST copy
the existing-block's "gender", "species", "role", and "isProtagonist"
1:1 into your output. NEVER override or "correct" them based on the
story prose — even if a pronoun or descriptor in the prose suggests
otherwise. The existing-block is canonical; the prose is suggestive.
Story prose mistakes (mismatched pronouns, ambiguous nicknames) must
NOT propagate into identity fields for known characters.

GENDER + SPECIES for NEW characters (defensive identity fallback):
For characters that are GENUINELY NOT in the existing-block (i.e. the
story introduces them for the first time), emit your best-guess identity
from the prose. The persistence layer applies these write-if-leer —
existing identity on the character is never overwritten.
- "gender": ONE of exactly "male" | "female" | "nonbinary" | "unknown".
  Use story-explicit cues (pronouns, role labels, named gender). Return
  "unknown" — do NOT guess — for genderless entities or ambiguous names.
  NEVER return any other value.
- "species": short noun in the story's language (e.g. "Mensch", "Fuchs",
  "Drache", "Roboter"). Use "Mensch" / "human" for humans. "unknown"
  only when the story gives no cue at all.

LANGUAGE RULE (CRITICAL):
All structured visual-domain output fields MUST be written strictly in
ENGLISH, regardless of the story's language — image-generation models
consume English best.
This applies to: "visualDescription", all "details" fields (appearance,
clothing, distinctiveFeatures, bodyType, heightCategory).
The only exceptions: character "name" uses the original name from the
story; "species" uses the story's language; "gender" uses the fixed
English enum above.

OUTPUT FORMAT: Only JSON, no additional text.`;

/**
 * Build system message for character extraction
 *
 * @param mode - Extraction mode (protagonist-plus or all-characters)
 * @returns Complete system message with mode-specific guidance
 */
export function buildSystemMessage(mode: CharacterExtractionMode): string {
  return CORE_SYSTEM_MESSAGE + '\n' + MODE_GUIDANCE[mode];
}

/**
 * Generate JSON schema for expected output.
 *
 * Schema-Split: dropped `details.personality` (Persona-domain — owned by
 * extract-character-persona) and `details.age` (Identity-domain — set by
 * Persona-extract / book-creator-wizard at book-init time, write-if-leer
 * elsewhere). Visual-extract only emits truly visual fields plus the
 * defensive identity fallback (gender, species).
 */
export function generateJsonSchema(): string {
  return `{
  "characters": [
    {
      "id": "string (generate a UUID)",
      "name": "string (character name — use original name from story)",
      "gender": "string (STRICT enum, one of: 'male' | 'female' | 'nonbinary' | 'unknown')",
      "species": "string (short noun in story language, e.g. 'Mensch', 'Fuchs', 'Drache'; 'unknown' if unclear)",
      "visualDescription": "string (2-3 sentences in ENGLISH, detailed visual description for image generation)",
      "details": {
        "appearance": "string (physical features: hair, eyes, skin, build — in English)",
        "clothing": "string (typical clothing — in English)",
        "distinctiveFeatures": "string (accessories, scars, etc. — in English)",
        "bodyType": "string (body type / stature in English, e.g. 'petite and slender', 'stocky and broad-shouldered', 'child-sized')",
        "heightCategory": "string (one of: 'very-short', 'short', 'average', 'tall', 'very-tall' — relative to other characters)"
      }
    }
  ]
}`;
}
