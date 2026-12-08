/**
 * POST /api/whiteboard/adaptive-message/initiate (R42 / lj07)
 *
 * R42 migration of `adaptive-message`. Inline Zod schema (legacy route was
 * schema-less). UseCase = 'whiteboard-chat'.
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { aiBaseRequestSchema } from '@/lib/api/schemas/ai.schema';
import { adaptiveIdeationUseCase } from '@/usecases/ai-usecases/whiteboard/adaptive-ideation.usecase';
import { resolveTemperature } from '@/lib/api/temperature';
import { isValidBookType, type BookType } from '@/shared/config/book-types.config';
import { isValidTargetAgeGroup } from '@/shared/config/target-age-group.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';

const adaptiveMessageSchema = aiBaseRequestSchema.extend({
  userMessage: z.string().min(1).max(10000),
  context: z.record(z.string(), z.unknown()).optional(),
  conversationHistory: z.array(z.unknown()).max(500).optional(),
  showTopicSwitch: z.boolean().optional(),
  /**
   * Adaptive ideation invocation mode.
   * - `full` (default): user-facing chat, generates 3 smartOptions for the UI
   * - `light`: AI-to-AI pipeline calls — skips smartOptions block (~1 000 input
   *   tokens + ~50 output tokens saved per turn). Used by whiteboardStoryPhase.
   */
  mode: z.enum(['full', 'light']).optional(),
  bookType: z.string().max(100).optional(),
  targetAgeGroup: z.string().max(100).optional(),
  scribomateBookData: z
    .object({
      bookId: z.string().uuid().optional(),
    })
    .passthrough()
    .optional(),
});

type Input = z.infer<typeof adaptiveMessageSchema>;
type Result = {
  assistantMessage: string;
  smartOptions: string[];
  readinessScore: number;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-chat',
  module: 'Whiteboard',
  action: 'Chatphase Create',
  endpoint: '/api/whiteboard/adaptive-message/initiate',
  requestSchema: adaptiveMessageSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);

    const conversationHistory: ConversationMessage[] = Array.isArray(input.conversationHistory)
      ? (input.conversationHistory as ConversationMessage[])
      : [];
    const context: WhiteboardContext = (input.context as WhiteboardContext) ?? {};
    const locale: Locale = input.bookLanguage === 'en' ? 'en' : 'de';
    const bookType: BookType | undefined = input.bookType && isValidBookType(input.bookType)
      ? (input.bookType as BookType)
      : undefined;
    const targetAgeGroup: string | undefined = input.targetAgeGroup && isValidTargetAgeGroup(input.targetAgeGroup)
      ? input.targetAgeGroup
      : undefined;

    const result = await adaptiveIdeationUseCase.execute({
      userMessage: input.userMessage,
      context,
      conversationHistory,
      model: input.model,
      temperature,
      prompt: input.userMessage,
      showTopicSwitch: input.showTopicSwitch ?? false,
      bookLanguage: locale,
      bookType,
      targetAgeGroup,
      reasoningEffort: input.reasoningEffort,
      mode: input.mode,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        assistantMessage: result.response.assistantMessage,
        smartOptions: result.response.smartOptions,
        readinessScore: result.response.readinessScore,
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
