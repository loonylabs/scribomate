/**
 * POST /api/ai/thumbnail/suggest-title/initiate
 *
 * Suggests a thumbnail title via the LLMJobOrchestrator pipeline.
 * Pure LLM call — no domain persistence.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { suggestThumbnailTitleUseCase } from '@/usecases/ai-usecases/thumbnail';
import { suggestThumbnailTitleSchema } from '@/lib/api/schemas/thumbnail.schemas';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import type { z } from 'zod';

type Input = z.infer<typeof suggestThumbnailTitleSchema>;
type Result = { suggestions: unknown[] };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'suggest-thumbnail-title',
  module: 'System',
  action: 'Thumbnail Title Suggest',
  endpoint: '/api/ai/thumbnail/suggest-title/initiate',
  requestSchema: suggestThumbnailTitleSchema,

  executeLLMCall: async (input) => {
    const model = input.model ?? (await resolveModelForUseCase('suggest-thumbnail-title', undefined));
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const result = await suggestThumbnailTitleUseCase.execute({
      prompt: {
        bookTitle: input.bookTitle,
        genre: input.genre,
        audience: input.audience,
        targetAgeGroup: input.targetAgeGroup,
        mood: input.mood,
        plot: input.plot,
        seoTitle: input.seoTitle,
        seoTags: input.seoTags,
        thumbnailContext: input.thumbnailContext ?? undefined,
        selectedSceneDescription: input.selectedSceneDescription,
      },
      model,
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
      data: { suggestions: result.suggestions },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
