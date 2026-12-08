/**
 * POST /api/whiteboard/extract-dna/initiate (R42 / lj07)
 *
 * R42 migration of `extract-dna` (legacy createWhiteboardRoute factory).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { whiteboardExtractDnaSchema } from '@/lib/api/schemas/ai.schema';
import { extractDNAUseCase } from '@/usecases/ai-usecases/whiteboard';
import { resolveTemperature } from '@/lib/api/temperature';
import { isValidBookType, type BookType } from '@/shared/config/book-types.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { z } from 'zod';

type Input = z.infer<typeof whiteboardExtractDnaSchema>;
type Result = { tags: unknown[] };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-extraction',
  module: 'Whiteboard',
  action: 'Compressphase Create',
  endpoint: '/api/whiteboard/extract-dna/initiate',
  requestSchema: whiteboardExtractDnaSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);
    const bookLanguage: Locale = input.bookLanguage === 'en' ? 'en' : 'de';
    const bookType: BookType | undefined = input.bookType && isValidBookType(input.bookType)
      ? input.bookType as BookType
      : undefined;

    const result = await extractDNAUseCase.execute({
      titles: input.titles,
      prompt: 'extract',
      model: input.model,
      temperature,
      reasoningEffort: input.reasoningEffort,
      bookLanguage,
      bookId: input.bookId,
      bookType,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
    };

    return {
      data: { tags: result.tags },
      model: result.model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: result.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
