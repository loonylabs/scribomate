/**
 * POST /api/voice-assignments/extract-voice-phrases/initiate
 *
 * Multi-Voice V2 — Lazy pre-step that generates a compact vocal-tonal noun
 * phrase per character ("kleine, neugierige Katze") in book-language.
 * Persists to cnt_entities.voice_config.voicePhrase[locale].
 *
 * Pre-validation gates (synchronous, no job created on cache-hit):
 *   - 404 Book not found
 *   - 403 Forbidden (user mismatch)
 *   - 200 short-circuit cached — every character already has a fresh phrase
 *     for the book locale (voicePhraseGeneratedFrom >= entity.updated_at).
 *     Returns isCached:true so the frontend skips the success-toast and
 *     resolves immediately.
 *
 * Worker:
 *   - executeLLMCall: re-loads characters + entity.updated_at stamps,
 *     filters to those needing (re)generation, runs ExtractVoicePhrase UseCase.
 *   - domainPersistence: per character, additively merges into
 *     cnt_entities.voice_config (preserves voiceName + any other future fields).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { extractVoicePhraseRequestSchema } from '@/lib/api/schemas/voice.schema';
import { extractVoicePhraseUseCase } from '@/usecases/ai-usecases/voice/extract-voice-phrase.usecase';
import {
  loadBookCharacterDetails,
  type CharacterDetail,
} from '@/lib/voice/characterDetailsLoader';
import { type UseCase } from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import type { EntityVoiceConfig } from '@/lib/voice/types';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

const USE_CASE: UseCase = 'extract-character-voice-phrase';
const LOG_CTX = 'voice-assignments/extract-voice-phrases/initiate';

type Input = z.infer<typeof extractVoicePhraseRequestSchema>;

interface BookRow {
  id: string;
  user_id: string;
  book_data: { book?: { language?: Locale } } | null;
}

interface EntityVoiceMeta {
  id: string;
  updated_at: string;
  voice_config: EntityVoiceConfig | null;
}

interface PhraseEntry {
  entityId: string;
  phrase: string;
}

interface Result {
  /** Phrases that were (re)generated and persisted in this run. */
  generated: PhraseEntry[];
  /** Phrases that were already fresh and skipped. */
  cached: number;
  total: number;
}

async function loadBook(
  serviceClient: Awaited<ReturnType<typeof import('@/lib/services/jobs/serviceClient').createJobServiceClient>>,
  bookId: string,
  userId: string,
): Promise<BookRow> {
  const { data: book, error } = await serviceClient
    .from('cnt_books')
    .select('id, user_id, book_data')
    .eq('id', bookId)
    .single();
  if (error || !book) {
    throw new Error('Book not found');
  }
  const row = book as unknown as BookRow;
  if (row.user_id !== userId) {
    throw new Error('Forbidden');
  }
  return row;
}

async function loadEntityVoiceMeta(
  serviceClient: Awaited<ReturnType<typeof import('@/lib/services/jobs/serviceClient').createJobServiceClient>>,
  entityIds: string[],
): Promise<Map<string, EntityVoiceMeta>> {
  if (entityIds.length === 0) return new Map();
  const { data, error } = await serviceClient
    .from('cnt_entities')
    .select('id, updated_at, voice_config')
    .in('id', entityIds);
  if (error) {
    throw new Error(`Failed to load entity voice metadata: ${error.message}`);
  }
  const rows = (data ?? []) as unknown as EntityVoiceMeta[];
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * Whether a character needs (re)generation for a given locale:
 *  - no entityId (defensive — should never happen post-loader) → skip
 *  - no voicePhrase[locale] → needs generation
 *  - voicePhraseGeneratedFrom[locale] < entity.updated_at → stale, regen
 *  - force=true → always regen
 */
function needsGeneration(
  character: CharacterDetail,
  meta: EntityVoiceMeta | undefined,
  locale: Locale,
  force: boolean,
): boolean {
  if (!character.entityId) return false;
  if (force) return true;
  const existing = meta?.voice_config?.voicePhrase?.[locale];
  if (!existing) return true;
  const generatedFrom = meta?.voice_config?.voicePhraseGeneratedFrom?.[locale];
  if (!generatedFrom) return true;
  if (!meta) return true;
  // Stale if entity has been edited since the phrase was generated.
  return new Date(meta.updated_at).getTime() > new Date(generatedFrom).getTime();
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: USE_CASE,
  module: 'Export Studio',
  action: 'Voice Phrase Extraction',
  endpoint: '/api/voice-assignments/extract-voice-phrases/initiate',
  requestSchema: extractVoicePhraseRequestSchema,

  // ──────────────────────────────────────────────────────────────────
  // Pre-validate: cache-hit short-circuit (no LLM, no credits).
  // ──────────────────────────────────────────────────────────────────
  preValidate: async (input, userId, serviceClient) => {
    let book: BookRow;
    try {
      book = await loadBook(serviceClient, input.bookId, userId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg === 'Forbidden' ? 403 : 404;
      return { kind: 'short-circuit', status, body: { error: msg } };
    }

    const locale: Locale = book.book_data?.book?.language === 'en' ? 'en' : 'de';
    const characters = await loadBookCharacterDetails(input.bookId, serviceClient);
    const characterIds = characters.map((c) => c.entityId).filter((id): id is string => !!id);
    const metaByEntity = await loadEntityVoiceMeta(serviceClient, characterIds);
    const force = input.force ?? false;

    const charactersToGenerate = characters.filter((c) =>
      needsGeneration(c, c.entityId ? metaByEntity.get(c.entityId) : undefined, locale, force),
    );

    if (charactersToGenerate.length === 0) {
      logger.info('[extract-voice-phrase] all phrases fresh — short-circuit', {
        context: LOG_CTX,
        metadata: { bookId: input.bookId, userId, locale, total: characters.length },
      });
      return {
        kind: 'short-circuit',
        status: 200,
        body: {
          success: true,
          data: {
            generated: [],
            cached: characters.length,
            total: characters.length,
          },
        },
      };
    }

    return { kind: 'ok' };
  },

  // ──────────────────────────────────────────────────────────────────
  // Worker — LLM call.
  // ──────────────────────────────────────────────────────────────────
  executeLLMCall: async (input, _jobId, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const book = await loadBook(serviceClient, input.bookId, userId);
    const locale: Locale = book.book_data?.book?.language === 'en' ? 'en' : 'de';

    const characters = await loadBookCharacterDetails(input.bookId, serviceClient);
    const characterIds = characters.map((c) => c.entityId).filter((id): id is string => !!id);
    const metaByEntity = await loadEntityVoiceMeta(serviceClient, characterIds);
    const force = input.force ?? false;

    const charactersToGenerate = characters.filter((c) =>
      needsGeneration(c, c.entityId ? metaByEntity.get(c.entityId) : undefined, locale, force),
    );

    const model = input.model || (await resolveModelForUseCase(USE_CASE, undefined));
    const temperature = await resolveTemperature(serviceClient, model, 'balanced');

    const llmResult = await extractVoicePhraseUseCase.execute({
      prompt: '',
      promptInput: { characters: charactersToGenerate },
      model,
      temperature,
      bookLanguage: locale,
    });

    const rAny = llmResult as typeof llmResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        generated: [],
        cached: characters.length - charactersToGenerate.length,
        total: characters.length,
        // Stash for domainPersistence.
        __llmParsed: llmResult.parsed,
        __locale: locale,
        __metaByEntity: Array.from(metaByEntity.entries()),
      } as unknown as Result,
      model: llmResult.model,
      provider: rAny.provider ?? 'unknown',
      inputTokens: llmResult.inputTokens ?? 0,
      outputTokens: llmResult.outputTokens ?? 0,
      reasoningTokens: rAny.reasoningTokens,
      cacheReadTokens: rAny.cacheReadTokens,
      costDollars: rAny.costDollars ?? 0,
    };
  },

  // ──────────────────────────────────────────────────────────────────
  // Worker — Domain persistence.
  // For each generated phrase, additively merge into cnt_entities.voice_config:
  //   { voiceName, updatedAt, voicePhrase, voicePhraseGeneratedFrom }
  // Snapshot the entity.updated_at value at this moment as the cache key,
  // so a later edit on the entity invalidates this locale's phrase.
  // ──────────────────────────────────────────────────────────────────
  domainPersistence: async (result, input, _userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();

    const stashed = result.data as unknown as {
      __llmParsed: { phrases: PhraseEntry[] };
      __locale: Locale;
      __metaByEntity: Array<[string, EntityVoiceMeta]>;
      cached: number;
      total: number;
    };
    const { __llmParsed: parsed, __locale: locale } = stashed;
    const metaByEntity = new Map<string, EntityVoiceMeta>(stashed.__metaByEntity);

    const generated: PhraseEntry[] = [];

    for (const entry of parsed.phrases) {
      const meta = metaByEntity.get(entry.entityId);
      // Defensive: drop unknown entityIds (UseCase already filters; double-guard here).
      if (!meta) continue;

      const existingConfig: EntityVoiceConfig =
        meta.voice_config ?? {
          // The phrase pre-step is allowed to run before casting; if no
          // voiceName is set yet we fill a placeholder that the cast step
          // will overwrite. Picking 'Charon' (neutral male informative)
          // keeps the partial config schema-valid until cast finishes.
          voiceName: 'Charon',
          updatedAt: new Date().toISOString(),
        };

      const nextConfig: EntityVoiceConfig = {
        ...existingConfig,
        voicePhrase: {
          ...(existingConfig.voicePhrase ?? {}),
          [locale]: entry.phrase,
        },
        voicePhraseGeneratedFrom: {
          ...(existingConfig.voicePhraseGeneratedFrom ?? {}),
          [locale]: meta.updated_at,
        },
        // Bump entity-level updatedAt to mark the config-side write — this
        // is the voice_config own timestamp, NOT entity.updated_at.
        updatedAt: new Date().toISOString(),
      };

      const nextJson = JSON.parse(JSON.stringify(nextConfig)) as Json;
      const { error: updErr } = await serviceClient
        .from('cnt_entities')
        .update({ voice_config: nextJson })
        .eq('id', entry.entityId);

      if (updErr) {
        logger.error('[extract-voice-phrase] persist failed', {
          context: LOG_CTX,
          metadata: { entityId: entry.entityId, error: updErr.message },
        });
        throw new Error(`Failed to save voice phrase for ${entry.entityId}: ${updErr.message}`);
      }

      generated.push({ entityId: entry.entityId, phrase: entry.phrase });
    }

    logger.info('[extract-voice-phrase] complete', {
      context: LOG_CTX,
      metadata: {
        bookId: input.bookId,
        locale,
        generated: generated.length,
        cached: stashed.cached,
        total: stashed.total,
      },
    });

    return {
      generated,
      cached: stashed.cached,
      total: stashed.total,
    };
  },
});
