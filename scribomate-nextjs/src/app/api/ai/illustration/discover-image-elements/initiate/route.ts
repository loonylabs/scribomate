/**
 * POST /api/ai/illustration/discover-image-elements/initiate (R42 / lj07)
 *
 * R42 migration of `discover-image-elements` to LLMJobOrchestrator.
 * Reuses the analyze-moment-ref EXEC_CONFIG entry for vision pricing.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { discoverMomentImageElementsUseCase } from '@/usecases/ai-usecases/illustration/DiscoverMomentImageElementsUseCase';
import { discoverMomentImageElementsRequestSchema } from '@/lib/api/schemas/illustration.schemas';
import { resolveTemperature } from '@/lib/api/temperature';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import { loadReferenceImage } from '@/lib/tti/referenceImageLoader';
import { readStorageConfig } from '@/lib/storage/config';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { z } from 'zod';

type Input = z.infer<typeof discoverMomentImageElementsRequestSchema>;
type Result = {
  newElements: unknown[];
  updatedElements: unknown[];
  updatedLocation: unknown;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'illustration-analyze-moment-ref',
  module: 'Export Studio',
  action: 'Image Elements Discover',
  endpoint: '/api/ai/illustration/discover-image-elements/initiate',
  requestSchema: discoverMomentImageElementsRequestSchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('illustration-analyze-moment-ref', undefined));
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

    const result = await discoverMomentImageElementsUseCase.execute({
      prompt: {
        imageBase64: base64,
        imageMimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
        targetLocation: input.targetLocation,
        currentSceneElements: input.currentSceneElements,
        bookLanguage: input.bookLanguage,
        cameraPerspective: input.cameraPerspective,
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
        newElements: result.newElements,
        updatedElements: result.updatedElements,
        updatedLocation: result.updatedLocation,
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
