/**
 * POST /api/whiteboard/generate-wild-ideas/initiate (R42 / lj07)
 *
 * R42 migration of `generate-wild-ideas` (legacy createWhiteboardRoute factory).
 * Uses an inline Zod schema (legacy route was schema-less).
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { whiteboardBaseSchema } from '@/lib/api/schemas/ai.schema';
import { generateWildIdeasUseCase } from '@/usecases/ai-usecases/whiteboard';
import { resolveTemperature } from '@/lib/api/temperature';
import { isValidBookType, type BookType } from '@/shared/config/book-types.config';
import type { Locale } from '@/lib/ai/schemas/types';

const wildIdeasSchema = whiteboardBaseSchema.extend({
  constraint: z.string().max(2000).optional(),
});

type Input = z.infer<typeof wildIdeasSchema>;
type Result = { loglines: unknown[] };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-wild-ideas',
  module: 'Whiteboard',
  action: 'Wild Ideas Generate',
  endpoint: '/api/whiteboard/generate-wild-ideas/initiate',
  requestSchema: wildIdeasSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);
    const bookLanguage: Locale = input.bookLanguage === 'en' ? 'en' : 'de';
    const bookType: BookType | undefined = input.bookType && isValidBookType(input.bookType)
      ? input.bookType as BookType
      : undefined;

    const result = await generateWildIdeasUseCase.execute({
      constraint: input.constraint || undefined,
      prompt: 'generate',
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
      data: { loglines: result.loglines },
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
