/**
 * POST /api/ai/compression/entity/initiate (R42 / lj07)
 *
 * R42 migration of `compression/entity` (legacy createSectionWizardRoute).
 * Pure LLM call — no domain persistence.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { compressEntityRequestSchema } from '@/lib/api/schemas/compression.schema';
import { compressEntityUseCase } from '@/usecases/ai-usecases/compression/compress-entity.usecase';
import { resolveTemperature } from '@/lib/api/temperature';
import { resolveBookLanguage } from '@/lib/api/validation';
import type { z } from 'zod';

type Input = z.infer<typeof compressEntityRequestSchema>;
type Result = {
  compressed: unknown;
  originalSize: number;
  compressedSize: number;
  reductionPercentage: number;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'generate-compression',
  module: 'Book Creator',
  action: 'Character Compress',
  endpoint: '/api/ai/compression/entity/initiate',
  requestSchema: compressEntityRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const temperature = await resolveTemperature(serviceClient, input.model, input.temperaturePreset);
    const resolvedBookLanguage = resolveBookLanguage(input.bookLanguage, undefined);

    const result = await compressEntityUseCase.execute({
      prompt: '',
      entityType: input.entityType,
      entityData: input.entityData,
      compressionLevel: input.compressionLevel,
      bookLanguage: resolvedBookLanguage,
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
        compressed: result.compressed,
        originalSize: result.originalSize,
        compressedSize: result.compressedSize,
        reductionPercentage: result.reductionPercentage,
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
