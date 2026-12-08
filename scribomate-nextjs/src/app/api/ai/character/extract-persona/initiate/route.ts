/**
 * POST /api/ai/character/extract-persona/initiate
 *
 * Schema split — Persona-extract pipeline. Runs at book-init time
 * (whiteboardStoryPhase + Story-Spark pipeline) and on manual re-init
 * from the CharacterMetadataModal "Persönlichkeit" (personality) tab.
 *
 * Writes ONLY into:
 *   - cnt_entities.data.persona.* (deep-merged)
 *   - cnt_entities entity-root description (Story-Domain prose seed)
 *   - Identity-flat fields write-if-empty (gender, species, age, role,
 *     isProtagonist) — never overwrite existing identity
 *
 * NEVER writes into cnt_entities.data.visual.* — that's the Visual-extract
 * pipeline's domain. Tests in upsertCharacterDomain.test.ts assert this.
 *
 * Pre-validation: 404 Book not found, 403 Forbidden. No cache-hit short-
 * circuit because Persona content is content-derived, not idempotent —
 * a re-run is intentionally a fresh extraction.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import {
  extractCharacterPersonaRequestSchema,
  type ExtractCharacterPersonaRequestBody,
  type ExtractCharacterPersonaResponse,
  type ExtractedPersonaCharacter,
} from '@/lib/api/schemas/character.schemas';
import { extractCharacterPersonaUseCase } from '@/usecases/ai-usecases/character/extract-character-persona.usecase';
import { upsertCharacterPersonaData } from '@/lib/services/entities/upsertCharacterDomain';
import { ensureBookHasWorld } from '@/lib/services/entities/ensureBookHasWorld';
import { coerceGender, type Gender } from '@/lib/api/schemas/entity.schemas';
import { type UseCase } from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';

const USE_CASE: UseCase = 'extract-character-persona';
const LOG_CTX = 'ai/character/extract-persona/initiate';

type Input = ExtractCharacterPersonaRequestBody;
type Result = ExtractCharacterPersonaResponse;

interface BookRow {
  id: string;
  user_id: string;
  book_data: { book?: { language?: Locale } } | null;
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
  if (error || !book) throw new Error('Book not found');
  const row = book as unknown as BookRow;
  if (row.user_id !== userId) throw new Error('Forbidden');
  return row;
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: USE_CASE,
  // Persona-extract is cross-pipeline (Whiteboard, Story Spark, Book
  // Creator manual re-init) — `Other` keeps the usage log honest about
  // the route entry-point, while the in-pipeline phase callers in
  // whiteboardStoryPhase / StorySparkPipelineOrchestrator log under
  // their own `Whiteboard` / `Story Spark` modules.
  module: 'Other',
  action: 'Character Persona Extract',
  endpoint: '/api/ai/character/extract-persona/initiate',
  requestSchema: extractCharacterPersonaRequestSchema,

  // ──────────────────────────────────────────────────────────────────
  // Pre-validate — book ownership only. No cache-hit short-circuit.
  // ──────────────────────────────────────────────────────────────────
  preValidate: async (input, userId, serviceClient) => {
    try {
      await loadBook(serviceClient, input.bookId, userId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg === 'Forbidden' ? 403 : 404;
      return { kind: 'short-circuit', status, body: { error: msg } };
    }
    return { kind: 'ok' };
  },

  // ──────────────────────────────────────────────────────────────────
  // LLM call.
  // ──────────────────────────────────────────────────────────────────
  executeLLMCall: async (input, _jobId, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const book = await loadBook(serviceClient, input.bookId, userId);
    const locale: Locale = book.book_data?.book?.language === 'en' ? 'en' : 'de';

    const model = input.model || (await resolveModelForUseCase(USE_CASE, undefined));
    const temperature = await resolveTemperature(serviceClient, model, 'balanced');

    const llmResult = await extractCharacterPersonaUseCase.execute({
      prompt: '',
      promptInput: {
        storyTitle: input.storyTitle,
        premise: input.premise,
        sections: input.sections,
        mainCharacter: input.mainCharacter,
        supportingCharacters: input.supportingCharacters,
        existingCharacters: input.existingCharacters,
        conversationContext: input.conversationContext,
        childName: input.childName,
        childAge: input.childAge,
        source: input.source,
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
        characters: llmResult.parsed.characters,
        upserted: 0,
      } as Result,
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
  // Domain persistence — upsert into cnt_entities via the
  // domain-aware persona helper. Atomic with credit-commit; throws
  // here ⇒ full refund.
  // ──────────────────────────────────────────────────────────────────
  domainPersistence: async (result, input, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();

    const characters = (result.data as Result).characters as ExtractedPersonaCharacter[];
    if (!characters || characters.length === 0) {
      return result.data;
    }

    const { worldId } = await ensureBookHasWorld({
      supabase: serviceClient,
      userId,
      bookId: input.bookId,
      bookTitle: input.storyTitle,
    });

    // Pre-load the world's character entities once for the loop below.
    const { EntityRepository } = await import('@/repositories/entity.repository');
    const existingEntities = await new EntityRepository(serviceClient).loadByType(
      worldId,
      userId,
      'character',
    );

    let upserted = 0;
    for (let i = 0; i < characters.length; i++) {
      const c = characters[i];
      if (!c.name) continue;

      const gender: Gender | undefined = coerceGender(c.gender);
      const isProtagonist = c.isProtagonist === true || (c.isProtagonist === undefined && i === 0);

      await upsertCharacterPersonaData({
        supabase: serviceClient,
        userId,
        worldId,
        bookId: input.bookId,
        name: c.name,
        description: c.description,
        persona: {
          traits: c.traits ?? [],
          speakingStyle: c.speakingStyle,
        },
        identity: {
          gender,
          species: c.species,
          age: c.age,
          role: c.role,
          isProtagonist,
        },
        role: isProtagonist ? 'protagonist' : c.role,
        displayOrder: i,
        existingEntities,
      });
      upserted += 1;
    }

    logger.info('[extract-character-persona] persisted', {
      context: LOG_CTX,
      metadata: {
        bookId: input.bookId,
        userId,
        source: input.source,
        upserted,
        characterNames: characters.map((c) => c.name),
      },
    });

    return {
      characters,
      upserted,
    } as Result;
  },
});
