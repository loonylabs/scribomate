/**
 * POST /api/whiteboard/generate-seed/initiate (R42 / lj07)
 *
 * R42 migration of `generate-seed` (legacy createWhiteboardRoute factory).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { whiteboardGenerateSeedSchema } from '@/lib/api/schemas/ai.schema';
import { generateSeedIdeaUseCase } from '@/usecases/ai-usecases/whiteboard';
import { resolveTemperature } from '@/lib/api/temperature';
import { isValidBookType, type BookType } from '@/shared/config/book-types.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { z } from 'zod';

type Input = z.infer<typeof whiteboardGenerateSeedSchema>;
type Result = { seedIdea: unknown };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-decomposition',
  module: 'Whiteboard',
  action: 'Story Concept Create',
  endpoint: '/api/whiteboard/generate-seed/initiate',
  requestSchema: whiteboardGenerateSeedSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);
    const bookLanguage: Locale = input.bookLanguage === 'en' ? 'en' : 'de';
    const bookType: BookType | undefined = input.bookType && isValidBookType(input.bookType)
      ? input.bookType as BookType
      : undefined;

    // Schema accepts both `tags` and `selectedTags` (refine guarantees ≥ 1)
    const tagsArray = (input.selectedTags && input.selectedTags.length > 0)
      ? input.selectedTags
      : (input.tags ?? []);

    const result = await generateSeedIdeaUseCase.execute({
      selectedTags: tagsArray,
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
      data: { seedIdea: result.seedIdea },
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
