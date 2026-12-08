/**
 * Multi-Voice — Cast Book Characters UseCase (ElevenLabs v3).
 *
 * Runs ONCE per book (not per section) as the pre-step before dialog parsing.
 * Takes a curated list of character details (Whiteboard concept or linked
 * entities) and produces a stable voice roster:
 *
 *   - For each character: canonical name + aliases (variants/nicknames the
 *     parser might use) + ElevenLabs voice + reasoning.
 *   - Optionally for the narrator: a voice + reasoning, BUT only when the
 *     current book has no narrator voice set yet — we never propose a
 *     replacement.
 *
 * The LLM picks a friendly ElevenLabs voice NAME (e.g. "Sarah"); this UseCase
 * maps the name to the opaque ElevenLabs voice ID before returning, so the
 * persisted `voiceName` in cnt_books.voice_config.adhocSpeakers is the synthesis
 * id consumed by the cascade resolver + dialog synthesis.
 *
 * Output is persisted by the route to `cnt_books.voice_config.adhocSpeakers`,
 * which the dialog parser consumes as `allowedSpeakers` (strict) and the
 * cascade resolver looks up for voice lookup.
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import { castCharactersLLMResultSchema } from '@/lib/api/schemas/voice.schema';
import {
  ELEVENLABS_VOICES,
  ELEVENLABS_VOICE_BY_ID,
  ELEVENLABS_NAME_TO_ID,
} from '@/lib/voice/adminProviderVoices';
import type { VoiceId } from '@/lib/voice/types';
import {
  voicesForGender,
  isStrictGender,
} from '@/lib/voice/voicePool';
import {
  type CharacterDetail,
  normalizeName,
} from '@/lib/voice/characterDetailsLoader';

// ---------------------------------------------------------------------------
// Request / Result types
// ---------------------------------------------------------------------------

export interface CastCharactersRequest extends BaseAIRequest<string> {
  prompt: string; // filled by execute() from promptInput
  model: string;
  bookLanguage?: Locale;
  promptInput: {
    characters: CharacterDetail[];
    /** Currently assigned narrator voice id — if present, LLM must NOT propose a different one. */
    currentNarratorVoice: VoiceId | null;
    /** Voice ids already locked to other characters. Must not be reused. */
    reservedVoices: VoiceId[];
  };
}

export interface CastCharactersLLMCharacter {
  name: string;
  aliases: string[];
  /** ElevenLabs voice id (mapped from the LLM's chosen voice name). */
  voiceName: VoiceId;
  reasoning: string;
}

export interface CastCharactersLLMNarrator {
  voiceName: VoiceId;
  reasoning: string;
}

export interface CastCharactersLLMOutput {
  narrator?: CastCharactersLLMNarrator;
  characters: CastCharactersLLMCharacter[];
}

export interface CastCharactersResult extends BaseAIResult {
  parsed: CastCharactersLLMOutput;
  generatedContent: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

// ---------------------------------------------------------------------------
// Name → id resolution
// ---------------------------------------------------------------------------

/**
 * Resolve a voice reference emitted by the LLM (a friendly catalog NAME, or an
 * id it copied verbatim) to the opaque ElevenLabs voice id. Returns null when
 * the reference matches neither a catalog name nor a catalog id.
 */
function resolveVoiceId(ref: string): VoiceId | null {
  if (ELEVENLABS_VOICE_BY_ID[ref]) return ref;
  return ELEVENLABS_NAME_TO_ID[ref.trim().toLowerCase()] ?? null;
}

// ---------------------------------------------------------------------------
// Prompt building
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are a voice casting director for multi-speaker audiobook synthesis
using ElevenLabs v3. Given a list of characters from a book, you assign each
character an ElevenLabs voice that fits their gender, traits, and role. You also
suggest name aliases the parser might encounter.

RULES:

1. **Voice assignment per character**:
   - Output the voice's NAME exactly as written in the catalog (e.g. "Sarah",
     "George"). Do NOT output ids, descriptions, or invented names.
   - **STRICT POOL**: When a character's entry contains
     \`Allowed voices for this character: <list of names>\`, you MUST pick a
     voice from that list. It has been filtered to the character's gender on
     the server — deviating produces an unambiguously wrong voice. This rule
     overrides every other heuristic.
   - Match \`gender\` to the voice's gender when provided (male character → male
     voice). If gender is unspecified, use traits + role as cues.
   - Match \`traits\` / description to the voice's character note (e.g. a warm,
     reassuring character → a "Reassuring" / "Warm storyteller" voice; a bright,
     clear character → a "Clear" / "Bright" voice).
   - Give each character a DISTINCT voice when possible. Reuse a voice only when
     the book has more characters than available voices — and then only for
     minor characters; justify in reasoning.
   - NEVER assign a voice listed as \`RESERVED\` — those are locked to other
     characters in this book.

2. **Aliases per character**:
   - Extract nicknames, short-forms, and descriptors the prose might use
     interchangeably with the canonical name (e.g. "der Frosch" for a green
     character called Turbosahne). Include only aliases that clearly refer to
     this exact character. \`aliases\` may be an empty array.

3. **Reasoning per character**:
   - 1 short sentence referencing the gender / trait / role cue that drove the
     choice. Language: match the book language provided in the user message.

4. **Narrator (conditional)**:
   - Only include \`narrator\` when \`CURRENT_NARRATOR_VOICE\` is \`null\`. If a
     narrator is already assigned, omit the \`narrator\` field entirely.
   - Default to a warm storyteller voice for neutral narration; a deeper or
     more mature voice for somber/serious tones. Justify in reasoning.

OUTPUT: Return ONLY valid JSON matching this shape (voiceName = catalog NAME):
{
  "narrator": {                            // OMIT when CURRENT_NARRATOR_VOICE is not null
    "voiceName": "George",
    "reasoning": "..."
  },
  "characters": [
    {
      "name": "Turbosahne",
      "aliases": ["Turbo", "der Frosch"],
      "voiceName": "Brian",
      "reasoning": "Male, cheeky frog — deep, comforting male voice."
    }
  ]
}

Return ONLY JSON. No markdown fences, no commentary.`;

function describeVoices(reserved: VoiceId[]): string {
  const reservedSet = new Set(reserved);
  return ELEVENLABS_VOICES.map((v) => {
    const tags: string[] = [v.gender];
    if (v.description) tags.push(v.description);
    if (reservedSet.has(v.id)) tags.push('RESERVED');
    return `  - ${v.name}: ${tags.join(', ')}`;
  }).join('\n');
}

function describeCharacter(
  c: CharacterDetail,
  reservedSet: ReadonlySet<VoiceId>,
): string {
  const parts: string[] = [`- ${c.name}`];
  if (c.isProtagonist) parts.push('[protagonist]');
  if (c.role) parts.push(`role: ${c.role}`);
  if (c.species) parts.push(`species: ${c.species}`);
  if (c.gender) parts.push(`gender: ${c.gender}`);
  if (c.traits && c.traits.length > 0) parts.push(`traits: ${c.traits.join(', ')}`);
  if (c.appearance) parts.push(`appearance: ${c.appearance}`);
  if (c.description) parts.push(`description: ${c.description.slice(0, 240)}`);
  const baseLine = parts.join(' | ');

  // Surface a strict per-character allowed-voices pool (by NAME) when the
  // character's gender is strict. The pool excludes reserved voices. When empty
  // (every matching voice already reserved) we skip the hint and let the LLM
  // pick from the full catalog — the validator will catch any out-of-pool pick.
  if (isStrictGender(c.gender)) {
    const poolNames = voicesForGender(c.gender)
      .filter((id) => !reservedSet.has(id))
      .map((id) => ELEVENLABS_VOICE_BY_ID[id]?.name)
      .filter((n): n is string => !!n);
    if (poolNames.length > 0) {
      return `${baseLine}\n  Allowed voices for this character: ${poolNames.join(', ')}`;
    }
  }
  return baseLine;
}

function buildUserPrompt(args: {
  characters: CharacterDetail[];
  currentNarratorVoice: VoiceId | null;
  reservedVoices: VoiceId[];
  bookLanguage: Locale;
}): string {
  const langLabel = args.bookLanguage === 'de' ? 'German (Deutsch)' : 'English';
  const currentNarratorName = args.currentNarratorVoice
    ? ELEVENLABS_VOICE_BY_ID[args.currentNarratorVoice]?.name ?? args.currentNarratorVoice
    : 'null';
  const reservedNames = args.reservedVoices.length > 0
    ? args.reservedVoices.map((id) => ELEVENLABS_VOICE_BY_ID[id]?.name ?? id).join(', ')
    : '(none)';

  const reservedSet = new Set(args.reservedVoices);
  const lines: string[] = [];
  lines.push(`Book language: ${langLabel}`);
  lines.push(`Write the reasoning values in ${langLabel}.`);
  lines.push('');
  lines.push(`CURRENT_NARRATOR_VOICE: ${currentNarratorName}`);
  lines.push(`RESERVED_VOICES: ${reservedNames}`);
  lines.push('');
  lines.push('Voice catalog (name: gender, character note [, flags]):');
  lines.push(describeVoices(args.reservedVoices));
  lines.push('');
  lines.push('Characters to cast:');
  for (const c of args.characters) {
    lines.push(describeCharacter(c, reservedSet));
  }
  lines.push('');
  lines.push('Return JSON only.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// UseCase
// ---------------------------------------------------------------------------

export class CastCharactersUseCase extends ScribomateBaseAIUseCase<
  string,
  CastCharactersRequest,
  CastCharactersResult
> {
  readonly useCase: UseCase = 'cast-book-characters';

  private _currentLocale: Locale = 'en';

  protected get systemMessage(): string {
    return SYSTEM_PROMPT;
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt) => prompt;
  }

  public override async execute(request: CastCharactersRequest): Promise<CastCharactersResult> {
    this._currentLocale = request.bookLanguage || 'en';

    const userPrompt = buildUserPrompt({
      characters: request.promptInput.characters,
      currentNarratorVoice: request.promptInput.currentNarratorVoice,
      reservedVoices: request.promptInput.reservedVoices,
      bookLanguage: this._currentLocale,
    });

    logger.info('[CastCharacters] starting', {
      context: 'CastCharactersUseCase',
      metadata: {
        characterCount: request.promptInput.characters.length,
        hasCurrentNarrator: request.promptInput.currentNarratorVoice != null,
        reservedVoices: request.promptInput.reservedVoices.length,
        model: request.model,
        locale: this._currentLocale,
      },
    });

    const baseRequest = { ...request, prompt: userPrompt };
    const result = await super.execute(baseRequest);
    const parsed = this.parseAndValidate(
      result.generatedContent,
      request.promptInput.currentNarratorVoice,
      request.promptInput.characters,
      request.promptInput.reservedVoices,
    );

    logger.info('[CastCharacters] done', {
      context: 'CastCharactersUseCase',
      metadata: {
        charactersAssigned: parsed.characters.length,
        narratorAssigned: parsed.narrator != null,
      },
    });

    return {
      ...result,
      parsed,
    };
  }

  private parseAndValidate(
    content: string,
    currentNarratorVoice: VoiceId | null,
    inputCharacters: CharacterDetail[] = [],
    reservedVoices: VoiceId[] = [],
  ): CastCharactersLLMOutput {
    let raw: unknown;
    try {
      const clean = content.replace(/```json\n?|\n?```/g, '').trim();
      raw = JSON.parse(clean);
    } catch (e) {
      logger.error('[CastCharacters] invalid JSON from LLM', {
        context: 'CastCharactersUseCase',
        metadata: {
          error: e instanceof Error ? e.message : String(e),
          preview: content.substring(0, 200),
        },
      });
      throw new Error(`cast-book-characters: invalid JSON response — ${e instanceof Error ? e.message : ''}`);
    }

    const validation = castCharactersLLMResultSchema.safeParse(raw);
    if (!validation.success) {
      const issues = validation.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
      logger.error('[CastCharacters] schema validation failed', {
        context: 'CastCharactersUseCase',
        metadata: { issues },
      });
      throw new Error(`cast-book-characters: schema validation failed — ${issues}`);
    }

    const data = validation.data as CastCharactersLLMOutput;

    // Map the LLM's friendly voice NAMES to opaque ElevenLabs ids. Unresolvable
    // references fall back to a gender-appropriate pool voice (handled below
    // for characters; narrator falls back to the catalog default).
    const fallbackNarratorId = voicesForGender(undefined)[0];
    if (data.narrator) {
      const id = resolveVoiceId(data.narrator.voiceName);
      data.narrator.voiceName = id ?? fallbackNarratorId;
    }

    // Defense: strip narrator if current narrator was already set.
    if (currentNarratorVoice != null && data.narrator) {
      logger.warn('[CastCharacters] LLM proposed narrator despite existing value — discarding', {
        context: 'CastCharactersUseCase',
        metadata: { proposed: data.narrator.voiceName, existing: currentNarratorVoice },
      });
      data.narrator = undefined;
    }

    // Semantic guard: accept an empty characters list only if there truly is
    // nothing to cast.
    if (data.characters.length === 0 && !data.narrator) {
      throw new Error(
        'cast-book-characters: LLM returned an empty result. No character voices and no narrator suggestion.',
      );
    }

    // Resolve each character's voice name → id, then enforce the strict
    // gender-pool constraint (defense-in-depth). On an unresolvable name or a
    // pool violation, remap to the first unreserved, not-yet-used pool voice.
    const reservedSet = new Set(reservedVoices);
    const usedVoices = new Set<VoiceId>();
    if (currentNarratorVoice) usedVoices.add(currentNarratorVoice);
    if (data.narrator) usedVoices.add(data.narrator.voiceName);

    const inputByName = new Map(
      inputCharacters.map((c) => [normalizeName(c.name), c] as const),
    );

    for (const c of data.characters) {
      const input = inputByName.get(normalizeName(c.name));
      const gender = input?.gender;
      const pool = voicesForGender(gender);
      const resolvedId = resolveVoiceId(c.voiceName);

      let finalId = resolvedId;
      const violatesPool = isStrictGender(gender) && (!resolvedId || !pool.includes(resolvedId));
      if (!resolvedId || violatesPool) {
        finalId =
          pool.find((v) => !reservedSet.has(v) && !usedVoices.has(v)) ??
          pool.find((v) => !reservedSet.has(v)) ??
          pool[0];
        logger.warn('[CastCharacters] voice remapped', {
          context: 'CastCharactersUseCase',
          metadata: {
            character: c.name,
            proposed: c.voiceName,
            remappedTo: finalId,
            reason: !resolvedId ? 'unresolved-name' : 'gender-pool-violation',
            gender,
          },
        });
        c.reasoning = `${c.reasoning} [auto-remapped to a valid ${gender ?? 'catalog'} voice]`;
      }

      c.voiceName = finalId!;
      usedVoices.add(c.voiceName);
    }

    return data;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string,
  ): CastCharactersResult {
    return {
      parsed: { characters: [] },
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }
}

export const castCharactersUseCase = new CastCharactersUseCase();
