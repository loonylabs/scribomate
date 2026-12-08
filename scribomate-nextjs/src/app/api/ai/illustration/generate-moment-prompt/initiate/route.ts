/**
 * POST /api/ai/illustration/generate-moment-prompt/initiate (R42 / lj07)
 *
 * R42 migration of `generate-moment-prompt` to LLMJobOrchestrator.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { generateMomentImagePromptUseCase } from '@/usecases/ai-usecases/illustration/GenerateMomentImagePromptUseCase';
import { generateMomentImagePromptRequestSchema } from '@/lib/api/schemas/illustration.schemas';
import { resolveTemperature } from '@/lib/api/temperature';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { z } from 'zod';

type Input = z.infer<typeof generateMomentImagePromptRequestSchema>;
type Result = { prompt: string; mentionedCharacters: string[] };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'illustration-generate-moment-prompt',
  module: 'Export Studio',
  action: 'Moment Prompt Generate',
  endpoint: '/api/ai/illustration/generate-moment-prompt/initiate',
  requestSchema: generateMomentImagePromptRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('illustration-generate-moment-prompt', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const result = await generateMomentImagePromptUseCase.execute({
      prompt: {
        momentDescription: input.momentDescription,
        visualElements: input.visualElements,
        sceneElements: input.sceneElements,
        sceneLocation: input.sceneLocation,
        cameraPerspective: input.cameraPerspective,
        mood: input.mood,
        characters: input.characters,
        storyTitle: input.storyTitle,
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
      data: {
        prompt: result.prompt,
        mentionedCharacters: result.mentionedCharacters,
      },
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
