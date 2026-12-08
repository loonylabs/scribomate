/**
 * POST /api/whiteboard/next-message/initiate (R42 / lj07)
 *
 * R42 migration of `next-message`. UseCase = 'agent-conversation-reflection'.
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { aiBaseRequestSchema } from '@/lib/api/schemas/ai.schema';
import { conversationReflectionUseCase } from '@/usecases/ai-usecases/agent/ConversationReflectionUseCase';
import { BookType, isValidBookType } from '@/shared/config/book-types.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';

const nextMessageSchema = aiBaseRequestSchema.extend({
  conversationHistory: z.array(z.unknown()).min(1).max(500),
  concept: z.string().max(50000).optional(),
  bookType: z.string().max(100).optional(),
  readinessScore: z.number().optional(),
});

type Input = z.infer<typeof nextMessageSchema>;
type Result = {
  nextMessage: string;
  coveredTopics: string[];
  missingTopics: string[];
  nextGoal: string;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'agent-conversation-reflection',
  module: 'Whiteboard',
  action: 'Chatphase Create',
  endpoint: '/api/whiteboard/next-message/initiate',
  requestSchema: nextMessageSchema,

  executeLLMCall: async (input) => {
    const conversationHistory = input.conversationHistory as ConversationMessage[];
    const locale: Locale = input.bookLanguage === 'en' ? 'en' : 'de';
    const concept = input.concept ?? '';
    const readinessScore = input.readinessScore ?? 0;

    const bookType = input.bookType && isValidBookType(input.bookType)
      ? input.bookType
      : BookType.ChildrensBook;

    const userMessages = conversationHistory.filter((m) => m.role === 'user');
    const roundNumber = userMessages.length;
    const totalRounds = Math.max(roundNumber + 3, 6);

    const result = await conversationReflectionUseCase.execute({
      prompt: {
        conversationHistory,
        concept,
        roundNumber,
        totalRounds,
        readinessScore,
        bookType,
      },
      bookLanguage: locale,
      model: input.model,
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
        nextMessage: result.nextMessage,
        coveredTopics: result.coveredTopics,
        missingTopics: result.missingTopics,
        nextGoal: result.nextGoal,
      },
      model: input.model,
      provider: r.provider ?? 'unknown',
      inputTokens: r.inputTokens ?? 0,
      outputTokens: r.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
