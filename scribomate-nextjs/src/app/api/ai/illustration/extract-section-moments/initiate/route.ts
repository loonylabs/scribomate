/**
 * POST /api/ai/illustration/extract-section-moments/initiate (R42 / lj07)
 *
 * R42 migration of `extract-section-moments` to LLMJobOrchestrator.
 * Includes the same post-processing the legacy route does (UUID assign,
 * sceneLocation merge, refMoment resolve) — runs inside the worker.
 */

import { v4 as uuidv4 } from 'uuid';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { extractSectionMomentsUseCase } from '@/usecases/ai-usecases/illustration';
import { extractSectionMomentsRequestSchema } from '@/lib/api/schemas/illustration.schemas';
import { resolveTemperature } from '@/lib/api/temperature';
import { mergeSceneLocation } from '@/lib/services/illustration/sceneLocationMerge';
import { resolveRefMoments } from '@/usecases/ai-usecases/illustration/shared/momentMetadataParsers';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SceneLocation } from '@/shared/types/tti.scene.types';
import type { z } from 'zod';

type Input = z.infer<typeof extractSectionMomentsRequestSchema>;
type Result = {
  moments: SectionMoment[];
  locations: Record<string, SceneLocation>;
};

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'illustration-extract-section-moments',
  module: 'Export Studio',
  action: 'Moment Extract',
  endpoint: '/api/ai/illustration/extract-section-moments/initiate',
  requestSchema: extractSectionMomentsRequestSchema,

  executeLLMCall: async (input) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const model = input.model ?? (await resolveModelForUseCase('illustration-extract-section-moments', undefined));
    const temperature = await resolveTemperature(serviceClient, model, input.temperaturePreset);

    const useCaseResult = await extractSectionMomentsUseCase.execute({
      prompt: {
        section: input.section,
        sectionIndex: input.sectionIndex,
        totalSections: input.totalSections,
        characters: input.characters,
        storyTitle: input.storyTitle,
        momentDensity: input.momentDensity,
        previousSections: input.previousSections,
      },
      model,
      temperature,
      reasoningEffort: input.reasoningEffort,
    });

    // Post-process moments — same logic as legacy route.
    const extractedLocations: Record<string, SceneLocation> = {};
    for (const m of useCaseResult.moments) {
      if (m.sceneLocation?.id) {
        extractedLocations[m.sceneLocation.id] = mergeSceneLocation(
          extractedLocations[m.sceneLocation.id],
          m.sceneLocation,
        );
      }
    }

    const momentsWithIds: SectionMoment[] = useCaseResult.moments.map((m) => ({
      id: uuidv4(),
      title: m.title,
      description: m.description,
      source: 'ai' as const,
      visualElements: m.visualElements,
      mood: m.mood,
      characterIds: m.characterIds,
      anchorContext: m.anchorContext,
      ...(m.sceneElements && { sceneElements: m.sceneElements }),
      ...(m.sceneLocation?.id && { sceneLocationId: m.sceneLocation.id }),
      ...(m.cameraPerspective && { cameraPerspective: m.cameraPerspective }),
      aspectRatio: '16:9' as const,
    }));

    const sameBatchMoments = momentsWithIds.map((m, i) => ({ id: m.id, momentIndex: i }));
    for (let i = 0; i < momentsWithIds.length; i++) {
      const rawRefs = useCaseResult.moments[i].rawRefMoments;
      if (rawRefs && rawRefs.length > 0) {
        const resolved = resolveRefMoments(
          rawRefs,
          input.previousSections,
          sameBatchMoments,
          input.sectionId,
          input.sectionIndex,
        );
        if (resolved.length > 0) {
          momentsWithIds[i] = { ...momentsWithIds[i], refMoments: resolved };
        }
      }
    }

    const r = useCaseResult as typeof useCaseResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        moments: momentsWithIds,
        locations: extractedLocations,
      },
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
