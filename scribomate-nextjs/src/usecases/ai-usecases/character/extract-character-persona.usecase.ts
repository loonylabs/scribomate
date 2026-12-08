/**
 * Character Schema-Split — Persona Extraction UseCase.
 *
 * Runs at book-init time (whiteboardStoryPhase + Story-Spark pipeline).
 * Distills vocal-tonal Persona data (`traits`, `speakingStyle`) and a
 * rich Story-Domain `description` from concept/premise/sections in the
 * book's language. Identity hints (`species`, `gender`, `age`, `role`,
 * `isProtagonist`) are also extracted and applied write-if-leer in
 * domainPersistence.
 *
 * Strict domain boundaries:
 *   - Writes ONLY into `cnt_entities.data.persona.*` and entity-root
 *     `description` (Story-Domain prose).
 *   - NEVER writes into `data.visual.*` — that's the Visual-extract
 *     pipeline's domain (Image-Generation cues, English).
 *
 * Polymorphic input by `source` discriminator:
 *   - whiteboard: storyTitle + premise + Concept{main,supporting}Characters
 *     + conversationContext
 *   - story-spark: storyTitle + premise + sections + childName/childAge
 *   - book-creator: existingCharacters from wizard (rare — wizard is
 *     user-input-driven, this is for re-init)
 *   - manual-reinit: same as the originating workflow + force-override
 *     of existing persona
 *
 * Output language: ALWAYS the book's language (DE or EN). The German
 * book's persona stays narrative-german; the English book's persona
 * stays narrative-english. NEVER English-prompt-optimized output —
 * that's the Visual-extract pipeline's job.
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import {
  extractCharacterPersonaLLMResultSchema,
  type ExtractCharacterPersonaPromptInput,
  type ExtractCharacterPersonaLLMOutput,
  type ExtractedPersonaCharacter,
} from '@/lib/api/schemas/character.schemas';

// ---------------------------------------------------------------------------
// Request / Result types
// ---------------------------------------------------------------------------

export interface ExtractCharacterPersonaRequest extends BaseAIRequest<string> {
  prompt: string;
  model: string;
  bookLanguage?: Locale;
  promptInput: ExtractCharacterPersonaPromptInput;
}

export interface ExtractCharacterPersonaResult extends BaseAIResult {
  parsed: ExtractCharacterPersonaLLMOutput;
  generatedContent: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You extract Persona-Domain character data from a story for use by the Voice-Pipeline (TTS) and the Section-Writing-Pipeline (LLM prose generation). You operate in the book's language — never translate, never optimize for image-generation prompts.

WHAT TO EXTRACT (per character):
1. **traits**: 2-5 vocal-tonal personality keywords in book-language ("gerissen", "mutig", "vorausschauend"; or "cunning", "brave", "thoughtful"). Adjectives that describe HOW the character sounds and acts — never visual descriptors. NEVER include words like "groß" / "kleine" / "rote Haare" — those are Visual-Domain.
2. **speakingStyle** (optional, 1 short prose sentence): a vocal-tonal hint for TTS like "lebhaft, spitzbübisch" or "ruhig und bedächtig". Keep it short, voice-relevant only.
3. **description**: a rich Story-Domain prose seed (1-3 sentences) in book-language that gives Section-Writing the narrative anchor. CAN include implicit visual hints in story-language ("kleine, struppig-braune Maus mit listigen Augen, lebt in der Speisekammer") — these are narrative cues, NOT image-prompts. Image-prompts are a separate pipeline.
4. **Identity hints** (optional): species, gender, age, role, isProtagonist. The persistence layer will write these only if not already set on the entity — your job is to provide best-guesses from the input.

CRITICAL DOMAIN BOUNDARIES:
- Do NOT emit any visual fields (appearance, clothing, bodyType, distinctiveFeatures, heightCategory, visualDescriptionPrompt). These belong to a separate Visual-Extraction pipeline.
- traits[] are TONAL ("gerissen") not VISUAL ("brown fur").
- description is NARRATIVE PROSE in book-language, not an English image prompt.

INPUT may include:
- Concept input (Whiteboard): {mainCharacter, supportingCharacters} with traits/description/appearance from user brainstorming. These are your AUTHORITATIVE BASELINE — copy traits, speakingStyle, and description verbatim unless they violate domain boundaries (visual instead of tonal) or the sections reveal explicitly contradicting behavior. Do NOT reinvent values that are already provided; refine and enrich only.
- Story content (Story-Spark): premise + sections. Extract from prose.
- Existing characters (Book-Creator): user-typed metadata. Treat as canonical — your output should refine, not contradict.

PROTAGONIST DETECTION:
- If concept input marks one character as main: that's the protagonist.
- Otherwise: pick the most-mentioned character with positive narrative arc.
- Set isProtagonist: true on exactly ONE character. Others get isProtagonist: false (or omit).

OUTPUT — return ONLY valid JSON in this shape:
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

Limits: extract 1-5 characters maximum. The protagonist + the most narratively important supporting characters. Skip extras with no dialogue / no story role.

Return ONLY JSON. No markdown fences, no commentary.`;

// ---------------------------------------------------------------------------
// User-prompt builder
// ---------------------------------------------------------------------------

function buildUserPrompt(input: ExtractCharacterPersonaPromptInput, locale: Locale): string {
  const langLabel = locale === 'de' ? 'German (Deutsch)' : 'English';
  const lines: string[] = [];
  lines.push(`Book language: ${langLabel}`);
  lines.push(`Write traits, speakingStyle, and description in ${langLabel}.`);
  lines.push(`Source workflow: ${input.source}`);
  lines.push('');

  if (input.storyTitle) {
    lines.push(`STORY TITLE: ${input.storyTitle}`);
  }
  if (input.premise) {
    lines.push('');
    lines.push(`PREMISE:\n${input.premise}`);
  }

  if (input.mainCharacter) {
    const mc = input.mainCharacter;
    const traits = mc.traits?.join(', ') || 'none';
    lines.push('');
    lines.push('MAIN CHARACTER (from whiteboard concept):');
    lines.push(`- Name: ${mc.name}`);
    if (mc.description) lines.push(`- Description: ${mc.description}`);
    if (mc.gender) lines.push(`- Gender: ${mc.gender}`);
    if (mc.species) lines.push(`- Species: ${mc.species}`);
    if (mc.appearance) lines.push(`- Appearance hint: ${mc.appearance}`);
    lines.push(`- Traits hints: ${traits}`);
  }

  if (input.supportingCharacters.length > 0) {
    lines.push('');
    lines.push('SUPPORTING CHARACTERS (from whiteboard concept):');
    for (const sc of input.supportingCharacters) {
      const parts = [`- ${sc.name}`];
      if (sc.role) parts.push(`role: ${sc.role}`);
      if (sc.gender) parts.push(`gender: ${sc.gender}`);
      if (sc.species) parts.push(`species: ${sc.species}`);
      if (sc.description) parts.push(`description: ${sc.description}`);
      if (sc.traits && sc.traits.length > 0) parts.push(`traits: ${sc.traits.join(', ')}`);
      lines.push(parts.join(' | '));
    }
  }

  if (input.existingCharacters.length > 0) {
    lines.push('');
    lines.push('EXISTING CHARACTERS (from book-creator wizard — these are canonical, refine but do not contradict):');
    for (const ec of input.existingCharacters) {
      const parts = [`- ${ec.name}`];
      if (ec.description) parts.push(`description: ${ec.description}`);
      if (ec.traits && ec.traits.length > 0) parts.push(`traits: ${ec.traits.join(', ')}`);
      lines.push(parts.join(' | '));
    }
  }

  if (input.childName) {
    lines.push('');
    lines.push('PERSONALIZATION (Story-Spark child):');
    lines.push(`- Child name: ${input.childName}${input.childAge ? `, age ${input.childAge}` : ''}`);
  }

  if (input.conversationContext) {
    lines.push('');
    lines.push(`WHITEBOARD CONVERSATION CONTEXT:\n${input.conversationContext.slice(0, 4000)}`);
  }

  if (input.sections.length > 0) {
    const trimmedSections = input.sections.slice(0, 3);
    lines.push('');
    lines.push('STORY SECTIONS (first 3):');
    for (let i = 0; i < trimmedSections.length; i++) {
      const s = trimmedSections[i];
      lines.push(`Section ${i + 1}${s.title ? ` "${s.title}"` : ''}:`);
      if (s.content) lines.push(s.content.slice(0, 4000));
      lines.push('');
    }
  }

  lines.push('');
  lines.push('Return JSON only.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// UseCase
// ---------------------------------------------------------------------------

export class ExtractCharacterPersonaUseCase extends ScribomateBaseAIUseCase<
  string,
  ExtractCharacterPersonaRequest,
  ExtractCharacterPersonaResult
> {
  readonly useCase: UseCase = 'extract-character-persona';

  protected get systemMessage(): string {
    return SYSTEM_PROMPT;
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt) => prompt;
  }

  public override async execute(
    request: ExtractCharacterPersonaRequest,
  ): Promise<ExtractCharacterPersonaResult> {
    const locale: Locale = request.bookLanguage || 'en';
    const userPrompt = buildUserPrompt(request.promptInput, locale);

    logger.info('[ExtractCharacterPersona] starting', {
      context: 'ExtractCharacterPersonaUseCase',
      metadata: {
        source: request.promptInput.source,
        hasMainCharacter: !!request.promptInput.mainCharacter,
        supportingCount: request.promptInput.supportingCharacters.length,
        existingCount: request.promptInput.existingCharacters.length,
        sectionsCount: request.promptInput.sections.length,
        model: request.model,
        locale,
      },
    });

    const baseRequest = { ...request, prompt: userPrompt };
    const result = await super.execute(baseRequest);
    const parsed = this.parseAndValidate(result.generatedContent);

    logger.info('[ExtractCharacterPersona] done', {
      context: 'ExtractCharacterPersonaUseCase',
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
      logger.error('[ExtractCharacterPersona] invalid JSON from LLM', {
        context: 'ExtractCharacterPersonaUseCase',
        metadata: {
          error: e instanceof Error ? e.message : String(e),
          preview: content.substring(0, 200),
        },
      });
      throw new Error(
        `extract-character-persona: invalid JSON response — ${e instanceof Error ? e.message : ''}`,
      );
    }

    const validation = extractCharacterPersonaLLMResultSchema.safeParse(raw);
    if (!validation.success) {
      const issues = validation.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
      logger.error('[ExtractCharacterPersona] schema validation failed', {
        context: 'ExtractCharacterPersonaUseCase',
        metadata: { issues },
      });
      throw new Error(
        `extract-character-persona: schema validation failed — ${issues}`,
      );
    }

    // Truncate to max 5 characters (defense against runaway extracts).
    const characters = validation.data.characters.slice(0, 5);
    return { characters };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string,
  ): ExtractCharacterPersonaResult {
    return {
      parsed: { characters: [] },
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }
}

export const extractCharacterPersonaUseCase = new ExtractCharacterPersonaUseCase();
