/**
 * POST /api/ai/world-lore/extract-facts/initiate
 *
 * Extracts new facts from written content to add to WorldLore. Used in
 * Section Creator before generating summary. Routes through the
 * LLMJobOrchestrator pipeline (atomic credit reservation + Realtime).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import {
  worldLoreExtractFactsRequestSchema,
  type WorldLoreExtractFactsRequestInput,
} from '@/lib/api/schemas/world-lore.schema';
import { extractLoreFactsUseCase } from '@/usecases/ai-usecases/world-lore';
import type { ExtractedLoreFacts } from '@/types/world-lore.types';

type Result = { extractedFacts: ExtractedLoreFacts };

export const POST = createLLMJobRoute<WorldLoreExtractFactsRequestInput, Result>({
  useCase: 'extract-lore-facts',
  module: 'Book Creator',
  action: 'World Lore Create',
  endpoint: '/api/ai/world-lore/extract-facts/initiate',
  requestSchema: worldLoreExtractFactsRequestSchema,

  executeLLMCall: async (input, _jobId, _userId) => {
    const llmResult = await extractLoreFactsUseCase.execute({
      prompt: {
        worldLore: input.worldLore,
        sectionContent: input.sectionContent,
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
      data: { extractedFacts: llmResult.extractedFacts },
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
