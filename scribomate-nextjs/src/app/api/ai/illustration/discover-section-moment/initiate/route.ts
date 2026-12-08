/**
 * POST /api/ai/illustration/discover-section-moment/initiate (R42 / lj07)
 *
 * R42 migration of `discover-section-moment` to LLMJobOrchestrator.
 * Post-processing (UUID assign, sceneLocation→sceneLocationId, refMoment
 * resolve, aspectRatio default) is delegated to the shared domain helper
 * `buildDiscoveredMoment` so the Lite Pipeline produces structurally
 * identical moments without code duplication.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { discoverSectionMomentUseCase } from '@/usecases/ai-usecases/illustration/DiscoverSectionMomentUseCase';
import { discoverSectionMomentRequestSchema } from '@/lib/api/schemas/illustration.schemas';
import { resolveTemperature } from '@/lib/api/temperature';
import { buildDiscoveredMoment } from '@/lib/services/illustration/sectionMomentDomain';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SceneLocation } from '@/shared/types/tti.scene.types';
import type { z } from 'zod';

type Input = z.infer<typeof discoverSectionMomentRequestSchema>;
type Result = {
  moment: SectionMoment | null;
  location: SceneLocation | undefined;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'illustration-discover-section-moment',
  module: 'Export Studio',
  action: 'Moment Discover',
  endpoint: '/api/ai/illustration/discover-section-moment/initiate',
  requestSchema: discoverSectionMomentRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('illustration-discover-section-moment', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const useCaseResult = await discoverSectionMomentUseCase.execute({
      prompt: {
        section: input.section,
        existingMoments: input.existingMoments,
        existingLocations: input.existingLocations,
        characters: input.characters,
        storyTitle: input.storyTitle,
        previousSections: input.previousSections,
        sectionIndex: input.sectionIndex,
      },
      model,
      temperature,
      reasoningEffort: input.reasoningEffort,
    });

    const { moment, location } = buildDiscoveredMoment(useCaseResult, {
      previousSections: input.previousSections,
    });

    const r = useCaseResult as typeof useCaseResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: { moment, location },
      model: useCaseResult.model || model,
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
