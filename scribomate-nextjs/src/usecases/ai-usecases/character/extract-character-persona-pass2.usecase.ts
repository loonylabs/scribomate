/**
 * Persona-Refine Pass-2 UseCase.
 *
 * Runs in the Export-Studio character-extraction pipeline AFTER the visual
 * extract has identified the full cast (incl. characters that the section
 * writer invented mid-pipeline and that Pass-1 — running on the concept
 * only — could not have known about).
 *
 * Two responsibilities:
 *   1. NEW characters (in the unified-cast but not yet persisted with
 *      persona): generate full persona (traits, speakingStyle, description,
 *      identity-best-guess from prose).
 *   2. EXISTING characters (already have Pass-1 persona): refine
 *      `description` and `speakingStyle` using the final section text;
 *      union-add new traits to the existing list. Identity fields
 *      (gender/species/role/isProtagonist) are NEVER overridden — they're
 *      the canonical entity store's responsibility (write-if-leer).
 *
 * Output schema is identical to Pass-1 (`extractCharacterPersonaLLMResultSchema`)
 * so the same persistence helper (`upsertCharacterPersonaData`) can consume
 * the output.
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import {
  extractCharacterPersonaLLMResultSchema,
  type ExtractCharacterPersonaLLMOutput,
  type ExtractedPersonaCharacter,
} from '@/lib/api/schemas/character.schemas';

// ---------------------------------------------------------------------------
// Prompt-input types
// ---------------------------------------------------------------------------

/** Existing character carrying their Pass-1 persona — refined, not replaced. */
export interface PersonaPass2ExistingCharacter {
  name: string;
  description?: string;
  traits?: string[];
  speakingStyle?: string;
  gender?: string;
  species?: string;
  role?: string;
  isProtagonist?: boolean;
}

/** Visual-extract roster — defines the FULL cast that Pass-2 must cover. */
export interface PersonaPass2UnifiedCharacter {
  name: string;
  gender?: string;
  species?: string;
}

export interface ExtractCharacterPersonaPass2PromptInput {
  storyTitle?: string;
  premise?: string;
  /** Full section content — Pass-2 sees prose, not just the concept outline. */
  sections: Array<{ title?: string; content?: string }>;
  /** Roster from Visual-extract — defines who the output must cover. */
  unifiedCharacters: PersonaPass2UnifiedCharacter[];
  /** Pass-1 persona data for the subset already persisted. */
  existingCharactersWithPersona: PersonaPass2ExistingCharacter[];
}

// ---------------------------------------------------------------------------
// Request / Result types
// ---------------------------------------------------------------------------

export interface ExtractCharacterPersonaPass2Request extends BaseAIRequest<string> {
  prompt: string;
  model: string;
  bookLanguage?: Locale;
  promptInput: ExtractCharacterPersonaPass2PromptInput;
}

export interface ExtractCharacterPersonaPass2Result extends BaseAIResult {
  parsed: ExtractCharacterPersonaLLMOutput;
  generatedContent: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are the Persona-Refine Pass-2 extractor. Pass-1 already produced persona data for characters that existed at concept time. The story has since been written and the Visual-extract has identified the full cast (which can include characters the section writer invented along the way). Your job: produce a complete, up-to-date persona roster covering EVERY character in the unified cast.

INPUTS YOU RECEIVE:
1. UNIFIED CAST — the authoritative roster of every character in this book (from Visual-extract). Your output MUST cover every name in this list.
2. EXISTING PERSONA — the subset of unified characters that already have Pass-1 persona data. Identity fields (gender, species, role, isProtagonist) on these are AUTHORITATIVE — copy them 1:1 if you emit them at all.
3. SECTIONS — the full prose. Use this as the source of truth for vocal-tonal cues and speaking-style.

PER-CHARACTER LOGIC:
- Character is in EXISTING PERSONA (match by exact name):
  * REFINE description — use the section prose to add narrative texture; keep the Pass-1 description as your starting point, do not contradict it.
  * REFINE speakingStyle — the prose now shows how this character actually talks; rewrite based on their dialogue and tone.
  * UNION-ADD traits — keep every Pass-1 trait, optionally add new ones the prose justifies. NEVER drop existing traits.
  * NEVER touch gender/species/role/isProtagonist — copy verbatim if you emit them, but the persistence layer will ignore them anyway.
- Character is in UNIFIED CAST but NOT in EXISTING PERSONA (new arrival):
  * Generate a full persona from scratch: 2-5 traits in book-language, a 1-sentence speakingStyle, a 1-3 sentence description.
  * Set isProtagonist: false (the existing-block already marks the protagonist).
  * Identity hints (gender, species, age, role): best-guess from prose. The persistence layer will write these write-if-leer.

CRITICAL DOMAIN BOUNDARIES (same as Pass-1):
- traits[] are TONAL ("gerissen") not VISUAL ("brown fur"). Never include physical descriptors.
- description is NARRATIVE PROSE in book-language, not an English image prompt.
- Do NOT emit visual fields (appearance, clothing, bodyType, etc.) — Visual-extract owns those.

OUTPUT — return ONLY valid JSON in this shape, covering EVERY name from UNIFIED CAST:
{
  "characters": [
    {
      "name": "...",
      "description": "...",
      "traits": ["...", "..."],
      "speakingStyle": "...",
      "gender": "male|female|nonbinary|unknown",
      "species": "...",
      "age": "...",
      "role": "...",
      "isProtagonist": true|false
    }
  ]
}

Return ONLY JSON. No markdown fences, no commentary.`;

// ---------------------------------------------------------------------------
// User-prompt builder
// ---------------------------------------------------------------------------

function buildUserPrompt(
  input: ExtractCharacterPersonaPass2PromptInput,
  locale: Locale,
): string {
  const langLabel = locale === 'de' ? 'German (Deutsch)' : 'English';
  const lines: string[] = [];
  lines.push(`Book language: ${langLabel}`);
  lines.push(`Write traits, speakingStyle, and description in ${langLabel}.`);
  lines.push('');

  if (input.storyTitle) {
    lines.push(`STORY TITLE: ${input.storyTitle}`);
  }
  if (input.premise) {
    lines.push('');
    lines.push(`PREMISE:\n${input.premise}`);
  }

  // Unified cast — drives the output coverage requirement.
  lines.push('');
  lines.push('UNIFIED CAST (authoritative — your output must cover every name in this list):');
  if (input.unifiedCharacters.length === 0) {
    lines.push('- (empty — extract every character that has a speaking role or named identity in the prose)');
  } else {
    for (const u of input.unifiedCharacters) {
      const idParts: string[] = [];
      if (u.gender) idParts.push(`gender: ${u.gender}`);
      if (u.species) idParts.push(`species: ${u.species}`);
      const suffix = idParts.length > 0 ? ` (${idParts.join(', ')})` : '';
      lines.push(`- ${u.name}${suffix}`);
    }
  }

  // Existing-with-persona — refine, do not replace.
  lines.push('');
  if (input.existingCharactersWithPersona.length === 0) {
    lines.push('EXISTING PERSONA: (none — every unified-cast character is new and needs full persona generation)');
  } else {
    lines.push('EXISTING PERSONA (refine these — preserve identity fields, union-add traits, refine description + speakingStyle):');
    for (const ec of input.existingCharactersWithPersona) {
      const parts = [`- ${ec.name}`];
      if (ec.gender) parts.push(`gender: ${ec.gender}`);
      if (ec.species) parts.push(`species: ${ec.species}`);
      if (ec.role) parts.push(`role: ${ec.role}`);
      if (typeof ec.isProtagonist === 'boolean') {
        parts.push(`isProtagonist: ${ec.isProtagonist}`);
      }
      if (ec.traits && ec.traits.length > 0) {
        parts.push(`traits: [${ec.traits.join(', ')}]`);
      }
      if (ec.speakingStyle) parts.push(`speakingStyle: ${ec.speakingStyle}`);
      if (ec.description) parts.push(`description: ${ec.description}`);
      lines.push(parts.join(' | '));
    }
  }

  // Sections — bring the prose. Cap content slice to keep prompt within
  // budget; full sections can balloon a Pass-2 prompt past 16k tokens.
  if (input.sections.length > 0) {
    lines.push('');
    lines.push('SECTIONS (full prose — use as source of truth for vocal-tonal cues):');
    for (let i = 0; i < input.sections.length; i++) {
      const s = input.sections[i];
      lines.push(`Section ${i + 1}${s.title ? ` "${s.title}"` : ''}:`);
      if (s.content) lines.push(s.content.slice(0, 6000));
      lines.push('');
    }
  }

  lines.push('');
  lines.push('Return JSON only. Cover every name from UNIFIED CAST.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// UseCase
// ---------------------------------------------------------------------------

export class ExtractCharacterPersonaPass2UseCase extends ScribomateBaseAIUseCase<
  string,
  ExtractCharacterPersonaPass2Request,
  ExtractCharacterPersonaPass2Result
> {
  readonly useCase: UseCase = 'extract-character-persona-pass2';

  protected get systemMessage(): string {
    return SYSTEM_PROMPT;
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt) => prompt;
  }

  public override async execute(
    request: ExtractCharacterPersonaPass2Request,
  ): Promise<ExtractCharacterPersonaPass2Result> {
    const locale: Locale = request.bookLanguage || 'en';
    const userPrompt = buildUserPrompt(request.promptInput, locale);

    logger.info('[ExtractCharacterPersonaPass2] starting', {
      context: 'ExtractCharacterPersonaPass2UseCase',
      metadata: {
        unifiedCount: request.promptInput.unifiedCharacters.length,
        existingPersonaCount: request.promptInput.existingCharactersWithPersona.length,
        sectionsCount: request.promptInput.sections.length,
        model: request.model,
        locale,
      },
    });

    const baseRequest = { ...request, prompt: userPrompt };
    const result = await super.execute(baseRequest);
    const parsed = this.parseAndValidate(result.generatedContent);

    logger.info('[ExtractCharacterPersonaPass2] done', {
      context: 'ExtractCharacterPersonaPass2UseCase',
      metadata: {
        characterCount: parsed.characters.length,
        characterNames: parsed.characters.map((c: ExtractedPersonaCharacter) => c.name),
      },
    });

    return { ...result, parsed };
  }

  private parseAndValidate(content: string): ExtractCharacterPersonaLLMOutput {
    let raw: unknown;
    try {
      const clean = content.replace(/```json\n?|\n?```/g, '').trim();
      raw = JSON.parse(clean);
    } catch (e) {
      logger.error('[ExtractCharacterPersonaPass2] invalid JSON from LLM', {
        context: 'ExtractCharacterPersonaPass2UseCase',
        metadata: {
          error: e instanceof Error ? e.message : String(e),
          preview: content.substring(0, 200),
        },
      });
      throw new Error(
        `extract-character-persona-pass2: invalid JSON response — ${e instanceof Error ? e.message : ''}`,
      );
    }

    const validation = extractCharacterPersonaLLMResultSchema.safeParse(raw);
    if (!validation.success) {
      const issues = validation.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
      logger.error('[ExtractCharacterPersonaPass2] schema validation failed', {
        context: 'ExtractCharacterPersonaPass2UseCase',
        metadata: { issues },
      });
      throw new Error(
        `extract-character-persona-pass2: schema validation failed — ${issues}`,
      );
    }

    return { characters: validation.data.characters };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string,
  ): ExtractCharacterPersonaPass2Result {
    return {
      parsed: { characters: [] },
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }
}

export const extractCharacterPersonaPass2UseCase = new ExtractCharacterPersonaPass2UseCase();
