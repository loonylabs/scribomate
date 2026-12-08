/**
 * POST /api/ai/book-summary/generate/initiate (R42 / lj07)
 *
 * R42 migration of `book-summary/generate`. Worker loads book + sections,
 * computes structured summaries, runs the LLM, and (when episodeId is set)
 * persists the bookSummary into cnt_series_episodes.episode_data.bookSummary.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { generateBookSummarySchema } from '@/lib/api/schemas/book-summary.schema';
import { generateBookSummaryUseCase } from '@/usecases/ai-usecases/series/generate-book-summary.usecase';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import type { Locale } from '@/lib/ai/schemas/types';
import type { SectionSummary } from '@/types/ScribomateBookData';
import type { z } from 'zod';

type Input = z.infer<typeof generateBookSummarySchema>;
type Result = { summary: string };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-book-summary',
  module: 'Book Creator',
  action: 'Book Summary Generate',
  endpoint: '/api/ai/book-summary/generate/initiate',
  requestSchema: generateBookSummarySchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { bookId, model } = input;

    const { data: book, error: bookError } = await serviceClient
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single() as { data: { title: string; book_data: Record<string, unknown> | null } | null; error: unknown };

    if (bookError || !book) {
      throw new Error('Book not found');
    }

    const bookBlock = (book.book_data?.book as Record<string, unknown> | undefined) ?? {};
    const lang = (bookBlock.language ?? bookBlock.bookLanguage) as string | undefined;
    const locale: Locale = lang === 'en' ? 'en' : 'de';

    const sectionRepo = createBookSectionRepository(serviceClient);
    const sections = await sectionRepo.loadByBookId(bookId);

    const sectionSummaries = sections
      .filter((s) => s.summary && (s.summary as SectionSummary).hasData)
      .sort((a, b) => a.sectionOrder - b.sectionOrder)
      .map((s) => {
        const sum = s.summary as SectionSummary;
        const parts: string[] = [];
        if (sum.plotProgression) parts.push(sum.plotProgression);
        if (sum.characters?.length) parts.push(`Characters: ${sum.characters.join(', ')}`);
        if (sum.endState) parts.push(`End state: ${sum.endState}`);
        if (sum.newInformation) parts.push(sum.newInformation);
        return {
          sectionNumber: s.sectionOrder + 1,
          title: s.name,
          summary: parts.join(' '),
        };
      })
      .filter((s) => s.summary.length > 0);

    if (sectionSummaries.length === 0) {
      throw new Error('No section summaries available for this book');
    }

    const result = await generateBookSummaryUseCase.execute({
      prompt: {
        bookTitle: book.title,
        sectionSummaries,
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
      data: { summary: result.summary },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, _userId, supabase) => {
    if (!input.episodeId) {
      return result.data;
    }
    const { data: episode } = await supabase
      .from('cnt_series_episodes')
      .select('episode_data')
      .eq('id', input.episodeId)
      .single() as { data: { episode_data: Record<string, unknown> | null } | null; error: unknown };

    const currentData = (episode?.episode_data as Record<string, unknown>) || {};
    await supabase
      .from('cnt_series_episodes')
      .update({
        episode_data: { ...currentData, bookSummary: result.data.summary },
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.episodeId);
    return result.data;
  },
});
