/**
 * POST /api/ai/world-lore/validate/initiate
 *
 * Validates draft content against WorldLore to detect consistency issues.
 * Used in Section Creator after draft generation. Routes through the
 * LLMJobOrchestrator pipeline (atomic credit reservation + Realtime).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import {
  worldLoreValidateRequestSchema,
  type WorldLoreValidateRequestInput,
} from '@/lib/api/schemas/world-lore.schema';
import { validateLoreConsistencyUseCase } from '@/usecases/ai-usecases/world-lore';
import type { LoreValidationResult } from '@/types/world-lore.types';

type Result = { validationResult: LoreValidationResult };

export const POST = createLLMJobRoute<WorldLoreValidateRequestInput, Result>({
  useCase: 'validate-lore-consistency',
  module: 'Book Creator',
  action: 'World Lore Create',
  endpoint: '/api/ai/world-lore/validate/initiate',
  requestSchema: worldLoreValidateRequestSchema,

  executeLLMCall: async (input, _jobId, _userId) => {
    const llmResult = await validateLoreConsistencyUseCase.execute({
      prompt: {
        worldLore: input.worldLore,
        draftContent: input.draftContent,
        sectionContext: input.sectionContext,
      },
      bookLanguage: input.bookLanguage ?? 'de',
      model: input.model ?? '',
    });

    const r = llmResult as typeof llmResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
    };

    return {
      data: { validationResult: llmResult.validationResult },
      model: llmResult.model,
      provider: r.provider ?? 'unknown',
      inputTokens: llmResult.inputTokens ?? 0,
      outputTokens: llmResult.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: llmResult.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
