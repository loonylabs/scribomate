/**
 * POST /api/whiteboard/extract-prompts/initiate (R42 / lj07)
 *
 * R42 migration of `extract-prompts`. Worker loads the whiteboard session,
 * runs the LLM, and persists the extracted prompts + phase transition back.
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { aiBaseRequestSchema } from '@/lib/api/schemas/ai.schema';
import { extractPromptsUseCase } from '@/usecases/ai-usecases/whiteboard';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { resolveTemperature } from '@/lib/api/temperature';
import type { Locale } from '@/lib/ai/schemas/types';

const extractPromptsSchema = aiBaseRequestSchema.extend({
  scribomateBookData: z
    .object({
      bookId: z.string().uuid(),
    })
    .passthrough(),
});

type Input = z.infer<typeof extractPromptsSchema>;
type Result = {
  extractedPrompts: unknown;
  messagesProcessed: number;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-extraction',
  module: 'Whiteboard',
  action: 'Extractphase Create',
  endpoint: '/api/whiteboard/extract-prompts/initiate',
  requestSchema: extractPromptsSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);
    const locale: Locale = input.bookLanguage === 'en' ? 'en' : 'de';
    const bookId = input.scribomateBookData.bookId;

    const whiteboardRepository = createWhiteboardSessionRepository(serviceClient);
    const whiteboardState = await whiteboardRepository.loadByBookId(bookId, userId);

    if (!whiteboardState) {
      throw new Error('Whiteboard session not found');
    }
    if (whiteboardState.currentPhase !== 'phase2') {
      throw new Error(`Extraction requires phase2. Current phase: ${whiteboardState.currentPhase || 'unknown'}`);
    }
    const conversationHistory = whiteboardState.conversationHistory || [];
    if (conversationHistory.length === 0) {
      throw new Error('No conversation history found');
    }

    const result = await extractPromptsUseCase.execute({
      conversationHistory,
      model: input.model,
      temperature,
      bookId,
      bookLanguage: locale,
      prompt: '',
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
        extractedPrompts: result.extractedPrompts,
        messagesProcessed: result.messagesProcessed,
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

  domainPersistence: async (result, input, userId, supabase) => {
    const bookId = input.scribomateBookData.bookId;
    const whiteboardRepository = createWhiteboardSessionRepository(supabase);
    const whiteboardState = await whiteboardRepository.loadByBookId(bookId, userId);
    if (whiteboardState) {
      whiteboardState.extractedPrompts = result.data.extractedPrompts as never;
      whiteboardState.currentPhase = 'complete';
      whiteboardState.isComplete = true;
      whiteboardState.lastSavedAt = new Date().toISOString();
      await whiteboardRepository.saveSession(whiteboardState, userId, bookId);
    }
    return result.data;
  },
});
