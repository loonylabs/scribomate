/**
 * POST /api/ai/translation/translate-section/initiate (R42 / lj07)
 *
 * R42 migration of `translate-section`. domainPersistence writes the
 * translated content into cnt_book_sections.translations[targetLocale]
 * (preserving existing ttsAudio reference).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { translateSectionRequestSchema } from '@/lib/api/schemas/translation.schemas';
import { translateSectionUseCase } from '@/usecases/ai-usecases/translation/translate-section.usecase';
import { resolveTemperature } from '@/lib/api/temperature';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { Locale } from '@/lib/ai/schemas/types';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

type Input = z.infer<typeof translateSectionRequestSchema>;
type Result = {
  translatedName: string;
  translatedContent: string;
  targetLocale: string;
  translatedAt: string;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'translate-section',
  module: 'Section Creator',
  action: 'Section Translate',
  endpoint: '/api/ai/translation/translate-section/initiate',
  requestSchema: translateSectionRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('translate-section', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const result = await translateSectionUseCase.execute({
      prompt: {
        sourceText: input.sourceText,
        sourceName: input.sourceName,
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
        translatedName: result.translatedName,
        translatedContent: result.translatedContent,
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

  domainPersistence: async (result, input, _userId, supabase) => {
    const { data: section } = await supabase
      .from('cnt_book_sections')
      .select('translations')
      .eq('id', input.sectionId)
      .single();
    if (!section) {
      throw new Error('Section not found');
    }
    const existingTranslations = (section.translations as Record<string, Record<string, unknown>>) || {};
    const updatedTranslations = {
      ...existingTranslations,
      [input.targetLocale]: {
        name: result.data.translatedName,
        content: result.data.translatedContent,
        translatedAt: result.data.translatedAt,
        ttsAudio: existingTranslations[input.targetLocale]?.ttsAudio || null,
      },
    };
    await supabase
      .from('cnt_book_sections')
      .update({ translations: updatedTranslations as unknown as Json })
      .eq('id', input.sectionId);
    return result.data;
  },
});
