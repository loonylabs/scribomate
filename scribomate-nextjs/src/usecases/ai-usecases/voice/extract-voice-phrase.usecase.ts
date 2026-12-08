/**
 * Multi-Voice V2 — Extract Character Voice Phrase UseCase.
 *
 * Lazy pre-step before dialog parsing. Distills a compact vocal-tonal noun
 * phrase per character ("kleine, neugierige Katze") from the merged
 * cnt_entities.data record (species/age/traits/role/distinctiveFeatures).
 * The phrase is the stable per-character anchor used by `expandSegmentStyle`
 * to build the per-segment TTS prompt — replacing the prior approach where
 * the parser LLM emitted a fresh full sentence per segment (which drifted
 * across segments).
 *
 * Persistence: cnt_entities.voice_config.voicePhrase[locale] +
 * voicePhraseGeneratedFrom[locale] = entity.updated_at at generation time.
 * The route owns persistence; this UseCase only generates.
 *
 * Small call: a few hundred output tokens for a typical book (3-5 characters).
 * Cheap model (super-budget tier).
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import { extractVoicePhraseLLMResultSchema } from '@/lib/api/schemas/voice.schema';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

// ---------------------------------------------------------------------------
// Request / Result types
// ---------------------------------------------------------------------------

export interface ExtractVoicePhraseRequest extends BaseAIRequest<string> {
  prompt: string; // filled by execute() from promptInput
  model: string;
  bookLanguage?: Locale;
  promptInput: {
    /** Characters whose phrases need to be (re)generated. Each MUST have entityId. */
    characters: CharacterDetail[];
  };
}

export interface ExtractVoicePhraseLLMEntry {
  entityId: string;
  phrase: string;
}

export interface ExtractVoicePhraseLLMOutput {
  phrases: ExtractVoicePhraseLLMEntry[];
}

export interface ExtractVoicePhraseResult extends BaseAIResult {
  parsed: ExtractVoicePhraseLLMOutput;
  generatedContent: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

// ---------------------------------------------------------------------------
// Prompt building
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You distill a compact vocal-tonal noun phrase for each character so a text-to-speech engine can read their lines in a stable, recognizable voice across an entire book. The phrase is the stable per-character anchor — at runtime our code wraps it as "Lies das als <phrase>:" (German) or "Read this as <phrase>:" (English).

INPUT: A list of characters with structured fields (species, age, gender, traits, role, distinctive features, description). The fields can be a mix of vocal-tonal cues ("calm, wise") and visual-narrative cues ("usually drawn with a striped tail", "mossy shell") — you filter for the vocal/personality cues and IGNORE pure visual descriptors.

OUTPUT FORMAT — each phrase is:
- A noun phrase (2-6 words typical, max 60 chars).
- VOCAL/TONAL, not visual: describe what the character SOUNDS like (curious, sleepy, gruff, gentle), not what they LOOK like (fluffy fur, big paws).
- Includes the species when relevant ("Katze", "snail", "Löwe") because species shapes voice expectations.
- Includes age/size when relevant ("klein", "young", "alt", "elderly").
- 1-2 vocal-personality adjectives ("neugierig", "ruhig, weise", "anfangs ängstlich").
- NEVER includes the character name.
- NEVER includes punctuation (no comma at the end, no period, no colon).
- NEVER includes the word "voice" or "stimme" — that's redundant in the wrapper.
- NEVER includes role like "protagonist" or "best friend" — only what affects the voice.
- Locale: the user message says which language to write the phrase in. ALL adjectives must agree grammatically with the chosen language and gender of the species noun.

FEW-SHOT EXAMPLES:

German examples:
  Input: { name: "Siggi", species: "Katze", age: "Young", gender: "female", traits: ["Curious, energetic, and clumsy; usually drawn with a striped tail and one ear folded over."], distinctiveFeatures: "One white paw, a bell on a red collar" }
  Output phrase: "kleine, neugierige Katze"
  (Why: visual cues inside traits ("striped tail", "ear folded over") and in distinctiveFeatures ("white paw", "bell") → ignored. Vocal cues from traits: "Curious, energetic" → "neugierig". Age "Young" + small species → "kleine". Gender female agreement on "kleine" / "neugierige".)

  Input: { name: "Finkador", species: "Schnecke", age: "Elderly", gender: "male", traits: ["Calm, wise, and patient; always shown with a mossy shell and half-closed eyes."], role: "A calm, wise friend who slows Siggi down" }
  Output phrase: "ruhige, weise Schnecke"
  (Why: "Calm, wise" → "ruhig, weise". "mossy shell", "half-closed eyes" are visual → ignored. "Elderly" implicit in tone, no need for "alte" — "ruhige, weise" already conveys it.)

  Input: { name: "Grollo", species: "Löwe", age: "Adult", gender: "male", traits: ["Initially anxious and trembling, later cheerful, lively, and roaring with laughter."], distinctiveFeatures: "Mane full of burrs and twigs" }
  Output phrase: "großer, anfangs ängstlicher Löwe"
  (Why: "anxious and trembling" → "ängstlich". "Adult" + Löwe → "großer". The narrative arc of becoming joyful is text-content, not stable character voice — we anchor on the dominant initial state, modifiers from the parser handle the shifts.)

English examples:
  Input: { name: "Siggi", species: "Katze" / "cat", age: "Young", gender: "female", traits: ["Curious, energetic, and clumsy"] }
  Output phrase: "small, curious cat"

  Input: { name: "Finkador", species: "Schnecke" / "snail", age: "Elderly", gender: "male", traits: ["Calm, wise, patient"] }
  Output phrase: "calm, wise snail"

  Input: { name: "Grollo", species: "Löwe" / "lion", age: "Adult", gender: "male", traits: ["Initially anxious and trembling, later cheerful"] }
  Output phrase: "large, initially anxious lion"

EDGE CASES:
- Empty/sparse character: if no useful vocal cues are present, fall back to "{age} {gender} {species}" or just "{gender} character" (e.g. "young female character"). Keep it short.
- Conflicting traits (e.g. both "shy" and "loud"): pick the dominant one referenced first or referenced more often. Mention only one or two.
- Non-anthropomorphic species (object, force, abstract entity): describe the speaking persona ("clear, mechanical voice" → "klare, mechanische Stimme" — exception: here "voice/Stimme" IS allowed because there is no species noun).

OUTPUT — return ONLY valid JSON in this shape, one entry per input character, in the same order:
{
  "phrases": [
    { "entityId": "<entityId from input>", "phrase": "<the phrase>" }
  ]
}

Return ONLY JSON. No markdown fences, no commentary.`;

function describeCharacter(c: CharacterDetail): string {
  const parts: string[] = [`- entityId: ${c.entityId}`, `name: ${c.name}`];
  if (c.species) parts.push(`species: ${c.species}`);
  if (c.age) parts.push(`age: ${c.age}`);
  if (c.gender) parts.push(`gender: ${c.gender}`);
  if (c.traits && c.traits.length > 0) parts.push(`traits: ${c.traits.join(' | ')}`);
  if (c.role) parts.push(`role: ${c.role}`);
  if (c.distinctiveFeatures) parts.push(`distinctiveFeatures: ${c.distinctiveFeatures}`);
  if (c.description) parts.push(`description: ${c.description.slice(0, 240)}`);
  return parts.join(' | ');
}

function buildUserPrompt(args: {
  characters: CharacterDetail[];
  bookLanguage: Locale;
}): string {
  const langLabel = args.bookLanguage === 'de' ? 'German (Deutsch)' : 'English';
  const lines: string[] = [];
  lines.push(`Book language: ${langLabel}`);
  lines.push(`Write the phrase values in ${langLabel}.`);
  lines.push('');
  lines.push('Characters:');
  for (const c of args.characters) {
    lines.push(describeCharacter(c));
  }
  lines.push('');
  lines.push('Return JSON only.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// UseCase
// ---------------------------------------------------------------------------

export class ExtractVoicePhraseUseCase extends ScribomateBaseAIUseCase<
  string,
  ExtractVoicePhraseRequest,
  ExtractVoicePhraseResult
> {
  readonly useCase: UseCase = 'extract-character-voice-phrase';

  protected get systemMessage(): string {
    return SYSTEM_PROMPT;
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt) => prompt;
  }

  public override async execute(
    request: ExtractVoicePhraseRequest,
  ): Promise<ExtractVoicePhraseResult> {
    const locale: Locale = request.bookLanguage || 'en';
    const userPrompt = buildUserPrompt({
      characters: request.promptInput.characters,
      bookLanguage: locale,
    });

    logger.info('[ExtractVoicePhrase] starting', {
      context: 'ExtractVoicePhraseUseCase',
      metadata: {
        characterCount: request.promptInput.characters.length,
        model: request.model,
        locale,
      },
    });

    const baseRequest = { ...request, prompt: userPrompt };
    const result = await super.execute(baseRequest);
    const parsed = this.parseAndValidate(
      result.generatedContent,
      request.promptInput.characters,
    );

    logger.info('[ExtractVoicePhrase] done', {
      context: 'ExtractVoicePhraseUseCase',
      metadata: { phraseCount: parsed.phrases.length },
    });

    return { ...result, parsed };
  }

  private parseAndValidate(
    content: string,
    inputCharacters: CharacterDetail[],
  ): ExtractVoicePhraseLLMOutput {
    let raw: unknown;
    try {
      const clean = content.replace(/```json\n?|\n?```/g, '').trim();
      raw = JSON.parse(clean);
    } catch (e) {
      logger.error('[ExtractVoicePhrase] invalid JSON from LLM', {
        context: 'ExtractVoicePhraseUseCase',
        metadata: {
          error: e instanceof Error ? e.message : String(e),
          preview: content.substring(0, 200),
        },
      });
      throw new Error(
        `extract-character-voice-phrase: invalid JSON response — ${e instanceof Error ? e.message : ''}`,
      );
    }

    const validation = extractVoicePhraseLLMResultSchema.safeParse(raw);
    if (!validation.success) {
      const issues = validation.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
      logger.error('[ExtractVoicePhrase] schema validation failed', {
        context: 'ExtractVoicePhraseUseCase',
        metadata: { issues },
      });
      throw new Error(`extract-character-voice-phrase: schema validation failed — ${issues}`);
    }

    const data = validation.data as ExtractVoicePhraseLLMOutput;

    // Defense: filter to only entityIds we actually asked for. The LLM
    // should only emit input characters, but we drop strays so persistence
    // never writes to an unrelated entity.
    const requestedIds = new Set(
      inputCharacters.map((c) => c.entityId).filter((id): id is string => !!id),
    );
    const filtered = data.phrases.filter((p) => requestedIds.has(p.entityId));
    if (filtered.length !== data.phrases.length) {
      logger.warn('[ExtractVoicePhrase] dropped phrases for unknown entityIds', {
        context: 'ExtractVoicePhraseUseCase',
        metadata: {
          dropped: data.phrases.length - filtered.length,
          totalReturned: data.phrases.length,
        },
      });
    }

    return { phrases: filtered };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string,
  ): ExtractVoicePhraseResult {
    return {
      parsed: { phrases: [] },
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }
}

export const extractVoicePhraseUseCase = new ExtractVoicePhraseUseCase();
