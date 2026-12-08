/**
 * POST /api/voice-assignments/cast/initiate (R42 / Block B)
 *
 * Multi-Voice V2 — Book-level character voice casting (pre-step to parsing).
 * Replaces the legacy POST /api/voice-assignments/cast route. Same end-to-end
 * behavior, routed through the LLMJobOrchestrator pipeline (atomic credit
 * reservation + Realtime status).
 *
 * Pre-validation gates (synchronous, no job created):
 *   - 404 Book not found
 *   - 403 Forbidden (user mismatch)
 *   - 422 NO_CHARACTERS — book has no characters yet
 *   - 200 short-circuit — nothing to cast (all entries already in registry,
 *     force=false, narrator already set). Returns the existing config.
 *
 * Worker:
 *   - executeLLMCall: re-loads book + character details, computes reserved
 *     voices, runs the cast UseCase.
 *   - domainPersistence: merges with existing registry (preserving manual
 *     entries), persists to cnt_books.voice_config, returns the merged
 *     adhocSpeakers + narrator.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { buildCachedShortCircuit } from '@/lib/services/jobs/cachedShortCircuit';
import { castCharactersRequestSchema } from '@/lib/api/schemas/voice.schema';
import { castCharactersUseCase } from '@/usecases/ai-usecases/voice/cast-characters.usecase';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { type UseCase } from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import type { BookVoiceConfig, AdhocSpeakerEntry, VoiceId } from '@/lib/voice/types';
import { DEFAULT_NARRATOR_VOICE_ID } from '@/lib/voice/adminProviderVoices';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

const USE_CASE: UseCase = 'cast-book-characters';
const LOG_CTX = 'voice-assignments/cast/initiate';

type Input = z.infer<typeof castCharactersRequestSchema>;

interface BookRow {
  id: string;
  user_id: string;
  voice_config: BookVoiceConfig | null;
  book_data: { book?: { language?: Locale } } | null;
}

interface Result {
  adhocSpeakers: AdhocSpeakerEntry[];
  narrator: { voiceName: VoiceId };
  added: number;
  preserved: number;
  narratorReasoning?: string;
}

function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function indexExisting(entries: AdhocSpeakerEntry[]): Map<string, AdhocSpeakerEntry> {
  const idx = new Map<string, AdhocSpeakerEntry>();
  for (const entry of entries) {
    idx.set(normalizeName(entry.name), entry);
    for (const alias of entry.aliases ?? []) {
      idx.set(normalizeName(alias), entry);
    }
  }
  return idx;
}

async function loadBook(
  serviceClient: Awaited<ReturnType<typeof import('@/lib/services/jobs/serviceClient').createJobServiceClient>>,
  bookId: string,
  userId: string,
): Promise<BookRow> {
  const { data: book, error } = await serviceClient
    .from('cnt_books')
    .select('id, user_id, voice_config, book_data')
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

export const POST = createLLMJobRoute<Input, Result>({
  useCase: USE_CASE,
  module: 'Export Studio',
  action: 'Character Cast',
  endpoint: '/api/voice-assignments/cast/initiate',
  requestSchema: castCharactersRequestSchema,

  // ──────────────────────────────────────────────────────────────────
  // Pre-validate: synchronous gates (no credits reserved on failure).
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

    const allCharacters = await loadBookCharacterDetails(input.bookId, serviceClient);
    if (allCharacters.length === 0) {
      logger.info('[cast-book-characters] no characters to cast', {
        context: LOG_CTX,
        metadata: { bookId: input.bookId, userId },
      });
      return {
        kind: 'short-circuit',
        status: 422,
        body: {
          error: {
            code: 'NO_CHARACTERS',
            message:
              'Noch keine Characters zum Casten vorhanden. Initialisiere zuerst die Characters (Export Studio → Characters Card).',
          },
        },
      };
    }

    const force = input.force ?? false;
    const currentConfig = book.voice_config ?? null;
    const currentNarratorVoice = currentConfig?.narrator?.voiceName ?? null;
    const existingSpeakers = currentConfig?.adhocSpeakers ?? [];
    const existingIdx = indexExisting(existingSpeakers);

    const charactersToCast = allCharacters.filter((c) => {
      const existing = existingIdx.get(normalizeName(c.name));
      if (!existing) return true;
      if (existing.source === 'manual') return false;
      return force;
    });

    // Nothing to cast → short-circuit with the existing config (no LLM, no
    // credits). Mirrors the legacy route exactly.
    if (charactersToCast.length === 0) {
      const fallbackNarrator = currentConfig?.narrator ?? { voiceName: DEFAULT_NARRATOR_VOICE_ID };
      if (currentNarratorVoice == null) {
        const nextConfig: BookVoiceConfig = {
          narrator: fallbackNarrator,
          adhocSpeakers: existingSpeakers,
          updatedAt: new Date().toISOString(),
        };
        const nextJson = JSON.parse(JSON.stringify(nextConfig));
        await serviceClient.from('cnt_books').update({ voice_config: nextJson }).eq('id', input.bookId);
      }
      return buildCachedShortCircuit<Result>({
        adhocSpeakers: existingSpeakers,
        narrator: fallbackNarrator,
        added: 0,
        preserved: existingSpeakers.length,
      });
    }

    return { kind: 'ok' };
  },

  // ──────────────────────────────────────────────────────────────────
  // Worker — LLM call.
  // Re-loads book + characters so the worker is self-sufficient and the
  // input/output contract stays minimal (no large-payload echo).
  // ──────────────────────────────────────────────────────────────────
  executeLLMCall: async (input, _jobId, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const book = await loadBook(serviceClient, input.bookId, userId);

    const force = input.force ?? false;
    const allCharacters = await loadBookCharacterDetails(input.bookId, serviceClient);
    const currentConfig = book.voice_config ?? null;
    const currentNarratorVoice = currentConfig?.narrator?.voiceName ?? null;
    const existingSpeakers = currentConfig?.adhocSpeakers ?? [];
    const existingIdx = indexExisting(existingSpeakers);

    const charactersToCast = allCharacters.filter((c) => {
      const existing = existingIdx.get(normalizeName(c.name));
      if (!existing) return true;
      if (existing.source === 'manual') return false;
      return force;
    });

    const reservedVoices: VoiceId[] = [];
    if (currentNarratorVoice) reservedVoices.push(currentNarratorVoice);
    for (const existing of existingSpeakers) {
      const isBeingReplaced = force && existing.source !== 'manual'
        && charactersToCast.some((c) => normalizeName(c.name) === normalizeName(existing.name));
      if (!isBeingReplaced) reservedVoices.push(existing.voiceName);
    }

    const model = input.model || (await resolveModelForUseCase(USE_CASE, undefined));
    const locale: Locale = book.book_data?.book?.language === 'en' ? 'en' : 'de';
    const temperature = await resolveTemperature(serviceClient, model, 'balanced');

    const llmResult = await castCharactersUseCase.execute({
      prompt: '',
      promptInput: {
        characters: charactersToCast,
        currentNarratorVoice,
        reservedVoices,
      },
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
        // Sentinel placeholder; domainPersistence builds the actual result.
        adhocSpeakers: [],
        narrator: { voiceName: DEFAULT_NARRATOR_VOICE_ID },
        added: 0,
        preserved: 0,
        // Stash LLM payload in the result so domainPersistence can read it.
        // Stripped from the final result_data before returning.
        __llmParsed: llmResult.parsed,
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
  // Worker — Domain persistence. Merges with existing config, writes
  // to cnt_books.voice_config.
  // ──────────────────────────────────────────────────────────────────
  domainPersistence: async (result, input, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const book = await loadBook(serviceClient, input.bookId, userId);

    const parsed = (result.data as unknown as { __llmParsed: { characters: { name: string; aliases?: string[]; voiceName: VoiceId; reasoning: string }[]; narrator?: { voiceName: VoiceId; reasoning: string } } }).__llmParsed;
    const force = input.force ?? false;

    // Protagonist lookup by name — drives the parser's first-person narration
    // attribution (I-narrator prose → protagonist voice instead of Narrator).
    const allCharacters = await loadBookCharacterDetails(input.bookId, serviceClient);
    const protagonistByName = new Map<string, boolean>(
      allCharacters.map((c) => [normalizeName(c.name), c.isProtagonist === true] as const),
    );
    const currentConfig = book.voice_config ?? null;
    const currentNarratorVoice = currentConfig?.narrator?.voiceName ?? null;
    const existingSpeakers = currentConfig?.adhocSpeakers ?? [];

    const mergedSpeakers: AdhocSpeakerEntry[] = [];
    for (const existing of existingSpeakers) {
      if (existing.source === 'manual') {
        mergedSpeakers.push(existing);
        continue;
      }
      if (force) {
        const replaced = parsed.characters.some(
          (c) => normalizeName(c.name) === normalizeName(existing.name),
        );
        if (replaced) continue;
      }
      // Backfill the protagonist flag on preserved 'cast' entries so legacy
      // books pick it up on the next (re-)cast without needing force.
      const known = protagonistByName.get(normalizeName(existing.name));
      mergedSpeakers.push(
        known === undefined ? existing : { ...existing, isProtagonist: known || undefined },
      );
    }

    let added = 0;
    for (const c of parsed.characters) {
      const existing = mergedSpeakers.find(
        (e) => normalizeName(e.name) === normalizeName(c.name),
      );
      if (existing) continue;
      mergedSpeakers.push({
        name: c.name,
        voiceName: c.voiceName,
        aliases: c.aliases && c.aliases.length > 0 ? c.aliases : undefined,
        reasoning: c.reasoning,
        source: 'cast',
        isProtagonist: protagonistByName.get(normalizeName(c.name)) || undefined,
      });
      added += 1;
    }

    const narrator =
      currentNarratorVoice != null
        ? currentConfig!.narrator
        : parsed.narrator
          ? { voiceName: parsed.narrator.voiceName }
          : currentConfig?.narrator ?? { voiceName: DEFAULT_NARRATOR_VOICE_ID };

    const nextConfig: BookVoiceConfig = {
      narrator,
      adhocSpeakers: mergedSpeakers,
      updatedAt: new Date().toISOString(),
    };
    const nextJson = JSON.parse(JSON.stringify(nextConfig));
    const { error: updErr } = await serviceClient
      .from('cnt_books')
      .update({ voice_config: nextJson as Json })
      .eq('id', input.bookId);

    if (updErr) {
      logger.error('[cast-book-characters] persist failed', {
        context: LOG_CTX,
        metadata: { bookId: input.bookId, error: updErr.message },
      });
      throw new Error(`Failed to save voice config: ${updErr.message}`);
    }

    const preserved = mergedSpeakers.length - added;
    logger.info('[cast-book-characters] complete', {
      context: LOG_CTX,
      metadata: {
        bookId: input.bookId,
        added,
        preserved,
        totalSpeakers: mergedSpeakers.length,
        narratorChanged: currentNarratorVoice == null && parsed.narrator != null,
      },
    });

    return {
      adhocSpeakers: mergedSpeakers,
      narrator: nextConfig.narrator,
      added,
      preserved,
      narratorReasoning: parsed.narrator?.reasoning,
    };
  },
});
