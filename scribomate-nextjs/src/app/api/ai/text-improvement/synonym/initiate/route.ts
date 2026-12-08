/**
 * POST /api/ai/text-improvement/synonym/initiate (R42 / lj07)
 *
 * R42 migration of `text-improvement/synonym` (legacy createSectionWizardRoute).
 * Pure LLM call — no domain persistence.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { synonymRequestSchema } from '@/lib/api/schemas/text-improvement.schema';
import { createSynonymSuggestionUseCase } from '@/usecases/ai-usecases/text-improvement/create-synonym-suggestion.usecase';
import { resolveTemperature } from '@/lib/api/temperature';
import type { z } from 'zod';

type Input = z.infer<typeof synonymRequestSchema>;
type Result = {
  suggestions: unknown[];
  originalWord: string;
  contextExplanation?: string;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-synonyms',
  module: 'System',
  action: 'Synonym Suggest',
  endpoint: '/api/ai/text-improvement/synonym/initiate',
  requestSchema: synonymRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);

    const result = await createSynonymSuggestionUseCase.execute({
      prompt: '',
      text: input.text,
      wordToReplace: input.wordToReplace,
      context: input.context,
      model: input.model,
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
        suggestions: result.suggestions,
        originalWord: result.originalWord,
        contextExplanation: result.contextExplanation,
      },
      model: result.model,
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
