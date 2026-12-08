/**
 * POST /api/ai/illustration/describe-image/initiate (R42 / lj07)
 *
 * R42 migration of `describe-image` to LLMJobOrchestrator.
 * Image loading + Vision-LLM call run inside the worker.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { describeImageUseCase } from '@/usecases/ai-usecases/illustration';
import { describeImageRequestSchema } from '@/lib/api/schemas/illustration.schemas';
import { resolveTemperature } from '@/lib/api/temperature';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import { loadReferenceImage } from '@/lib/tti/referenceImageLoader';
import { readStorageConfig } from '@/lib/storage/config';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { z } from 'zod';

type Input = z.infer<typeof describeImageRequestSchema>;
type Result = { description: string };

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'illustration-describe-image',
  module: 'Export Studio',
  action: 'Image Describe',
  endpoint: '/api/ai/illustration/describe-image/initiate',
  requestSchema: describeImageRequestSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('illustration-describe-image', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    // Resolve OAuth token — the image lives in the user's Google Drive.
    const { provider: storageProvider } = readStorageConfig();
    let authToken: string | null = null;
    if (storageProvider === 'google_drive') {
      authToken = await getValidTokenWithLiveCheck(serviceClient, userId, 'google');
      if (!authToken) {
        throw new Error('Google Drive access not configured or token expired');
      }
    }

    const { base64, mimeType } = await loadReferenceImage(
      serviceClient,
      input.imageStoragePath,
      input.bookId,
      input.imageStoragePath,
      authToken,
      'moment',
      userId,
    );

    const result = await describeImageUseCase.execute({
      prompt: {
        imageBase64: base64,
        imageMimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
      },
      model,
      temperature,
      reasoningEffort: input.reasoningEffort,
      bookLanguage: 'en',
      bookId: input.bookId,
    });

    const r = result as typeof result & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      inputTokens?: number;
      outputTokens?: number;
      costDollars?: number;
      usage?: { inputTokens?: number; outputTokens?: number };
    };

    return {
      data: { description: result.description },
      model: result.model || model,
      provider: r.provider ?? 'unknown',
      inputTokens: r.inputTokens ?? r.usage?.inputTokens ?? 0,
      outputTokens: r.outputTokens ?? r.usage?.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result) => result.data,
});
