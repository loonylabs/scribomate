/**
 * POST /api/ai/illustration/compose-moment-ref-prompt/initiate (R42 / lj07)
 *
 * R42 migration of `compose-moment-ref-prompt` to LLMJobOrchestrator.
 * Custom route (not in any factory) — feeds the LLM call through
 * createLLMJobRoute directly.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { composeMomentRefPromptUseCase } from '@/usecases/ai-usecases/illustration/ComposeMomentRefPromptUseCase';
import { composeMomentRefPromptRequestSchema } from '@/lib/api/schemas/illustration.schemas';
import { resolveTemperature } from '@/lib/api/temperature';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { z } from 'zod';

type Input = z.infer<typeof composeMomentRefPromptRequestSchema>;
type Result = { prompt: string; mentionedCharacters: string[] };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'illustration-compose-moment-ref-prompt',
  module: 'Export Studio',
  action: 'Moment Ref Compose',
  endpoint: '/api/ai/illustration/compose-moment-ref-prompt/initiate',
  requestSchema: composeMomentRefPromptRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('illustration-compose-moment-ref-prompt', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    // Backend failsafe: strip stage layer elements (mirror legacy).
    const safeSelectedElements = input.selectedElements.filter((el) => !el.isStageLayerElement);

    const result = await composeMomentRefPromptUseCase.execute({
      prompt: {
        sectionText: input.sectionText,
        momentDescription: input.momentDescription,
        selectedElements: safeSelectedElements,
        deselectedElements: input.deselectedElements,
        characters: input.characters,
        visualElements: input.visualElements,
        sceneLocation: input.sceneLocation,
        cameraPerspective: input.cameraPerspective,
        mood: input.mood,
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
      inputTokens?: number;
      outputTokens?: number;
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
