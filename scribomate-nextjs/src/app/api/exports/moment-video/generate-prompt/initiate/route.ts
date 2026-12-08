/**
 * POST /api/exports/moment-video/generate-prompt/initiate
 *
 * Transforms extracted moment data into optimized, cinematic TTV prompts.
 * Preprocessing step before video generation. Routes through the
 * LLMJobOrchestrator pipeline (atomic credit reservation + Realtime).
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { resolveTemperature } from '@/lib/api/temperature';
import { type UseCase } from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { generateMomentVideoPromptUseCase } from '@/usecases/ai-usecases/video';
import {
  generateMomentVideoPromptRequestSchema,
  type GenerateMomentVideoPromptRequestBody,
} from '@/lib/api/schemas/video.schemas';

const USE_CASE: UseCase = 'video-generate-moment-prompt';

interface Result {
  prompt: string;
  cameraMotion?: string;
  subjectAnimation?: string;
  mentionedCharacters: string[];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export const POST = createLLMJobRoute<GenerateMomentVideoPromptRequestBody, Result>({
  useCase: USE_CASE,
  module: 'System',
  action: 'Moment Prompt Generate',
  endpoint: '/api/exports/moment-video/generate-prompt/initiate',
  requestSchema: generateMomentVideoPromptRequestSchema,

  executeLLMCall: async (input, _jobId, _userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const resolvedModel = input.model || (await resolveModelForUseCase(USE_CASE, undefined));
    const temperature = await resolveTemperature(serviceClient, resolvedModel, input.temperaturePreset);

    const useCaseResult = await generateMomentVideoPromptUseCase.execute({
      prompt: {
        momentDescription: input.momentDescription,
        visualElements: input.visualElements,
        mood: input.mood,
        characters: input.characters,
        storyTitle: input.storyTitle,
      },
      model: resolvedModel,
      temperature,
      reasoningEffort: input.reasoningEffort,
    });

    const r = useCaseResult as typeof useCaseResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        prompt: useCaseResult.prompt,
        cameraMotion: useCaseResult.cameraMotion,
        subjectAnimation: useCaseResult.subjectAnimation,
        mentionedCharacters: useCaseResult.mentionedCharacters,
        model: useCaseResult.model || resolvedModel,
        inputTokens: useCaseResult.inputTokens ?? 0,
        outputTokens: useCaseResult.outputTokens ?? 0,
      },
      model: useCaseResult.model || resolvedModel,
      provider: r.provider ?? 'unknown',
      inputTokens: useCaseResult.inputTokens ?? 0,
      outputTokens: useCaseResult.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
