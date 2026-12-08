/**
 * POST /api/ai/translation/translate-book-title/initiate (R42 / lj07)
 *
 * R42 migration of `translate-book-title`. domainPersistence writes the
 * translated title into cnt_books.translations[targetLocale].title.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { translateBookTitleRequestSchema } from '@/lib/api/schemas/translation.schemas';
import { translateBookTitleUseCase } from '@/usecases/ai-usecases/translation/translate-book-title.usecase';
import { resolveTemperature } from '@/lib/api/temperature';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { Locale } from '@/lib/ai/schemas/types';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

type Input = z.infer<typeof translateBookTitleRequestSchema>;
type Result = {
  translatedTitle: string;
  targetLocale: string;
  translatedAt: string;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'translate-book-title',
  module: 'Book Creator',
  action: 'Title Translate',
  endpoint: '/api/ai/translation/translate-book-title/initiate',
  requestSchema: translateBookTitleRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('translate-book-title', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const result = await translateBookTitleUseCase.execute({
      prompt: {
        sourceTitle: input.sourceTitle,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
      },
      bookLanguage: input.sourceLocale as Locale,
      model,
      temperature,
      reasoningEffort: input.reasoningEffort,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
      inputTokens?: number;
      outputTokens?: number;
    };

    return {
      data: {
        translatedTitle: result.translatedTitle,
        targetLocale: input.targetLocale,
        translatedAt: new Date().toISOString(),
      },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: r.inputTokens ?? 0,
      outputTokens: r.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, userId, supabase) => {
    const { data: book } = await supabase
      .from('cnt_books')
      .select('translations')
      .eq('id', input.bookId)
      .eq('user_id', userId)
      .single();
    if (!book) {
      throw new Error('Book not found');
    }
    const existingTranslations = (book.translations as Record<string, Record<string, unknown>>) || {};
    const updatedTranslations = {
      ...existingTranslations,
      [input.targetLocale]: {
        ...(existingTranslations[input.targetLocale] || {}),
        title: result.data.translatedTitle,
        translatedAt: result.data.translatedAt,
      },
    };
    await supabase
      .from('cnt_books')
      .update({ translations: updatedTranslations as unknown as Json })
      .eq('id', input.bookId);
    return result.data;
  },
});
