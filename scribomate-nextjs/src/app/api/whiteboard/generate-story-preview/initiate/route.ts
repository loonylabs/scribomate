/**
 * POST /api/whiteboard/generate-story-preview/initiate (R42 / lj07)
 *
 * R42 migration of `generate-story-preview`. Worker loads session + book,
 * runs the LLM, persists the preview into sess_whiteboard.generated_content
 * and (if applicable) updates the book title from a default name.
 *
 * Cache-hit short-circuit (R91) — same pattern as `generate-blurb/initiate`:
 * `preValidate` returns the cached preview verbatim if
 * `sess_whiteboard.generated_content.storyPreview.conversationCount` matches
 * the session's current `conversationHistory.length`. The cached entry
 * carries no book-rename signal, so on a hit we always return
 * `bookNameUpdated: false` — the rename only fires on a fresh LLM call.
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { aiBaseRequestSchema } from '@/lib/api/schemas/ai.schema';
import {
  generateStoryPreviewUseCase,
  type StoryPreviewData,
} from '@/usecases/ai-usecases/whiteboard/generate-story-preview.usecase';
import { resolveTemperature } from '@/lib/api/temperature';
import { isValidBookType, type BookType } from '@/shared/config/book-types.config';
import { buildCachedShortCircuit } from '@/lib/services/jobs/cachedShortCircuit';
import { checkWhiteboardSessionCache } from '@/lib/services/whiteboard/sessionCache';
import type { Locale } from '@/lib/ai/schemas/types';
import type { Json } from '@/lib/supabase/database.types';

// `model` is optional here (route falls back to `resolveModelForUseCase`
// when callers omit it) — override the base schema's required `model`.
const generateStoryPreviewSchema = aiBaseRequestSchema.extend({
  sessionId: z.string().min(1),
  bookId: z.string().uuid().optional(),
  bookType: z.string().max(100).optional(),
  model: z.string().optional(),
});

type Input = z.infer<typeof generateStoryPreviewSchema>;
interface Result {
  preview: unknown;
  bookNameUpdated: boolean;
  newBookName?: string;
}

const DEFAULT_BOOK_NAMES = ['Unbenanntes Buch', 'Untitled Book', 'Neues Buch', 'New Book'];

interface SessionRow {
  session_data: {
    conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }>;
  } | null;
  book_id: string | null;
  generated_content: Record<string, unknown> | null;
}

interface BookRow {
  title: string;
  book_data: {
    book?: { bookType?: string; language?: Locale };
  } | null;
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-story-preview',
  module: 'Whiteboard',
  action: 'Story Preview Create',
  endpoint: '/api/whiteboard/generate-story-preview/initiate',
  requestSchema: generateStoryPreviewSchema,

  preValidate: async (input, userId, supabase) => {
    const cache = await checkWhiteboardSessionCache<StoryPreviewData>(
      supabase,
      input.sessionId,
      userId,
      'storyPreview',
    );
    if (cache.hit) {
      return buildCachedShortCircuit<Result>({
        preview: cache.data,
        bookNameUpdated: false,
      });
    }
    return { kind: 'ok' };
  },

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { resolveModelForUseCase } = await import('@/shared/config/usecase-model-resolver');
    const model = input.model ?? (await resolveModelForUseCase('whiteboard-story-preview', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const { data: session } = await (serviceClient
      .from('sess_whiteboard')
      .select('session_data, book_id, generated_content')
      .eq('session_id', input.sessionId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{ data: SessionRow | null; error: unknown }>);

    if (!session) {
      throw new Error('Session not found');
    }

    const bookId = input.bookId || session.book_id || undefined;
    let bookType: BookType | undefined;
    let bookLanguage: Locale = 'de';
    let bookTitle: string | null = null;
    if (bookId) {
      const { data: bookData } = await (serviceClient
        .from('cnt_books')
        .select('title, book_data')
        .eq('id', bookId)
        .single() as unknown as Promise<{ data: BookRow | null; error: unknown }>);
      if (bookData) {
        bookTitle = bookData.title;
        if (bookData.book_data?.book?.bookType && isValidBookType(bookData.book_data.book.bookType)) {
          bookType = bookData.book_data.book.bookType as BookType;
        }
        if (bookData.book_data?.book?.language) {
          bookLanguage = bookData.book_data.book.language;
        }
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
      throw new Error('Not enough conversation history to generate a story preview');
    }

    const aiResult = await generateStoryPreviewUseCase.execute({
      conversationHistory,
      bookLanguage: locale,
      bookType: finalBookType,
      model,
      temperature,
      reasoningEffort: input.reasoningEffort,
    });

    // Compute book-title-update side-effect inline so domainPersistence can apply it.
    let bookNameUpdated = false;
    let newBookName: string | undefined;
    if (bookId && aiResult.preview.suggestedTitle && bookTitle) {
      const isDefaultName =
        DEFAULT_BOOK_NAMES.includes(bookTitle) ||
        bookTitle.startsWith('Book_') ||
        bookTitle.startsWith('Buch_');
      if (isDefaultName) {
        bookNameUpdated = true;
        newBookName = aiResult.preview.suggestedTitle;
      }
    }

    const r = aiResult as typeof aiResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        preview: aiResult.preview as unknown,
        bookNameUpdated,
        newBookName,
      },
      model: aiResult.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: aiResult.inputTokens ?? 0,
      outputTokens: aiResult.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, userId, supabase) => {
    const { data: session } = await (supabase
      .from('sess_whiteboard')
      .select('session_data, generated_content, book_id')
      .eq('session_id', input.sessionId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{
        data: { session_data: SessionRow['session_data']; generated_content: Record<string, unknown> | null; book_id: string | null } | null;
        error: unknown;
      }>);

    const conversationCount = session?.session_data?.conversationHistory?.length ?? 0;
    const cachedContent = session?.generated_content || {};
    const updatedGeneratedContent = {
      ...cachedContent,
      storyPreview: {
        data: result.data.preview,
        generatedAt: new Date().toISOString(),
        conversationCount,
      },
    };
    await supabase
      .from('sess_whiteboard')
      .update({ generated_content: updatedGeneratedContent as unknown as Json })
      .eq('session_id', input.sessionId)
      .eq('user_id', userId);

    if (result.data.bookNameUpdated && result.data.newBookName) {
      const bookId = input.bookId || session?.book_id;
      if (bookId) {
        await supabase
          .from('cnt_books')
          .update({ title: result.data.newBookName })
          .eq('id', bookId);
      }
    }

    return result.data;
  },
});
