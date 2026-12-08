/**
 * POST /api/whiteboard/generate-blurb/initiate (R42 / lj07)
 *
 * R42 migration of `generate-blurb`. Worker loads session + book metadata,
 * runs the LLM, persists the blurb into sess_whiteboard.generated_content
 * (cache key by conversationCount).
 *
 * Cache-hit short-circuit (R91) — `preValidate` returns the cached blurb
 * verbatim if `sess_whiteboard.generated_content.blurb.conversationCount`
 * matches the session's current `conversationHistory.length`. No LLM call,
 * no credit reservation, no job row. The frontend helper
 * `postViaJobPipeline` resolves immediately via the `cached: true` branch.
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { aiBaseRequestSchema } from '@/lib/api/schemas/ai.schema';
import { generateBlurbUseCase, type BlurbData } from '@/usecases/ai-usecases/whiteboard/generate-blurb.usecase';
import { resolveTemperature } from '@/lib/api/temperature';
import { isValidBookType, type BookType } from '@/shared/config/book-types.config';
import { buildCachedShortCircuit } from '@/lib/services/jobs/cachedShortCircuit';
import { checkWhiteboardSessionCache } from '@/lib/services/whiteboard/sessionCache';
import type { Locale } from '@/lib/ai/schemas/types';
import type { Json } from '@/lib/supabase/database.types';

const generateBlurbSchema = aiBaseRequestSchema.extend({
  sessionId: z.string().min(1),
  bookType: z.string().max(100).optional(),
});

type Input = z.infer<typeof generateBlurbSchema>;
type Result = { blurb: unknown };

interface SessionRow {
  session_data: {
    conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }>;
  } | null;
  book_id: string | null;
  generated_content: Record<string, unknown> | null;
}

interface BookRow {
  book_data: {
    book?: { bookType?: string; language?: Locale };
  } | null;
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-blurb',
  module: 'Whiteboard',
  action: 'Story Blurb Create',
  endpoint: '/api/whiteboard/generate-blurb/initiate',
  requestSchema: generateBlurbSchema,

  preValidate: async (input, userId, supabase) => {
    const cache = await checkWhiteboardSessionCache<BlurbData>(
      supabase,
      input.sessionId,
      userId,
      'blurb',
    );
    if (cache.hit) {
      return buildCachedShortCircuit<Result>({ blurb: cache.data });
    }
    return { kind: 'ok' };
  },

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);

    const { data: session } = await (serviceClient
      .from('sess_whiteboard')
      .select('session_data, book_id, generated_content')
      .eq('session_id', input.sessionId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{ data: SessionRow | null; error: unknown }>);

    if (!session) {
      throw new Error('Session not found');
    }

    let bookType: BookType | undefined;
    let bookLanguage: Locale = 'de';
    if (session.book_id) {
      const { data: bookData } = await (serviceClient
        .from('cnt_books')
        .select('book_data')
        .eq('id', session.book_id)
        .single() as unknown as Promise<{ data: BookRow | null; error: unknown }>);
      if (bookData?.book_data?.book?.bookType && isValidBookType(bookData.book_data.book.bookType)) {
        bookType = bookData.book_data.book.bookType as BookType;
      }
      if (bookData?.book_data?.book?.language) {
        bookLanguage = bookData.book_data.book.language;
      }
    }

    const locale: Locale = input.bookLanguage || bookLanguage;
    const finalBookType: BookType | undefined =
      input.bookType && isValidBookType(input.bookType)
        ? (input.bookType as BookType)
        : bookType;

    const sd = session.session_data || {};
    const conversationHistory = sd.conversationHistory || [];

    if (conversationHistory.length < 2) {
      throw new Error('Not enough conversation history to generate a blurb');
    }

    const result = await generateBlurbUseCase.execute({
      conversationHistory,
      bookLanguage: locale,
      bookType: finalBookType,
      model: input.model,
      temperature,
      reasoningEffort: input.reasoningEffort,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: { blurb: result.blurb },
      model: result.model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, userId, supabase) => {
    const { data: session } = await (supabase
      .from('sess_whiteboard')
      .select('session_data, generated_content')
      .eq('session_id', input.sessionId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{ data: { session_data: SessionRow['session_data']; generated_content: Record<string, unknown> | null } | null; error: unknown }>);
    const conversationCount = session?.session_data?.conversationHistory?.length ?? 0;
    const cachedContent = session?.generated_content || {};
    const updatedGeneratedContent = {
      ...cachedContent,
      blurb: {
        data: result.data.blurb,
        generatedAt: new Date().toISOString(),
        conversationCount,
      },
    };
    await supabase
      .from('sess_whiteboard')
      .update({ generated_content: updatedGeneratedContent as unknown as Json })
      .eq('session_id', input.sessionId)
      .eq('user_id', userId);
    return result.data;
  },
});
