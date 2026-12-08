/**
 * POST /api/ai/thumbnail/extract-context/initiate (R42 / lj07)
 *
 * R42 migration of `thumbnail/extract-context`. Worker loads book +
 * sections, runs the LLM, persists thumbnailContext into
 * book_data.book.thumbnailContext (atomic merge).
 *
 * If there is no section content, the worker throws → job fails. Caller
 * should pre-validate (or the legacy 200 + null path stays available
 * while the flag is OFF).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { extractThumbnailContextSchema } from '@/lib/api/schemas/thumbnail.schemas';
import { extractThumbnailContextUseCase } from '@/usecases/ai-usecases/thumbnail';
import { createBookSectionRepository } from '@/repositories/book-section.repository';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ScribomateBookData, ThumbnailContext } from '@/types/ScribomateBookData';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

type Input = z.infer<typeof extractThumbnailContextSchema>;
type Result = { thumbnailContext: ThumbnailContext | null };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'extract-thumbnail-context',
  module: 'Export Studio',
  action: 'Thumbnail Context Extract',
  endpoint: '/api/ai/thumbnail/extract-context/initiate',
  requestSchema: extractThumbnailContextSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { bookId } = input;
    const model = input.model ?? (await resolveModelForUseCase('extract-thumbnail-context', undefined));

    const { data: book, error: bookError } = await serviceClient
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single() as { data: { title: string; book_data: ScribomateBookData | null } | null; error: unknown };

    if (bookError || !book) throw new Error('Book not found');

    const bookDataObj = book.book_data || ({} as Record<string, unknown>);
    const bookSection = ((bookDataObj as ScribomateBookData)?.book as Record<string, unknown> | undefined) || {};
    const locale: Locale = (bookSection.language as Locale) || 'de';

    const sectionRepo = createBookSectionRepository(serviceClient);
    const sections = await sectionRepo.loadByBookId(bookId);

    const sectionInputs = sections
      .sort((a, b) => a.sectionOrder - b.sectionOrder)
      .map((s) => ({
        name: s.name,
        content: (s.rewrite?.content || s.selectedDraft?.content || '').trim(),
      }))
      .filter((s) => s.content.length > 0);

    if (sectionInputs.length === 0) {
      throw new Error('No section content available — extraction skipped');
    }

    const result = await extractThumbnailContextUseCase.execute({
      prompt: {
        bookTitle: book.title,
        sections: sectionInputs,
      },
      bookLanguage: locale,
      model,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: { thumbnailContext: result.thumbnailContext },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, userId, supabase) => {
    if (!result.data.thumbnailContext) {
      return result.data;
    }
    const { data: freshBook } = await supabase
      .from('cnt_books')
      .select('book_data, version')
      .eq('id', input.bookId)
      .eq('user_id', userId)
      .single() as { data: { book_data: Record<string, unknown> | null; version: number } | null; error: unknown };

    const freshBookData = (freshBook?.book_data as Record<string, unknown> | null) || {};
    const freshBookObj = (freshBookData.book as Record<string, unknown>) || {};
    const updatedBookData = {
      ...freshBookData,
      book: {
        ...freshBookObj,
        thumbnailContext: result.data.thumbnailContext,
      },
    };
    await supabase
      .from('cnt_books')
      .update({
        book_data: updatedBookData as unknown as Json,
        version: (freshBook?.version || 0) + 1,
        last_modified_at: new Date().toISOString(),
      })
      .eq('id', input.bookId);
    return result.data;
  },
});
