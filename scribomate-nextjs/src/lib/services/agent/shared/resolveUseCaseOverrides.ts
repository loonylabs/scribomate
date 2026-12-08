/**
 * Resolve per-usecase model/temperature/reasoning overrides from AgentConfig.
 *
 * Returns an object that can be spread into useCase.execute() calls.
 * Falls back to config.contentModel, then to the central usecase.config.ts default.
 *
 * @since Per-UseCase Model Selection v1.0
 */

import type { AgentConfig } from '../agent.types';
import type { UseCase } from '@/shared/config/model-availability.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { TEMPERATURE_PRESETS, type ReasoningEffort } from '@/shared/types/model-config.types';

/**
 * Resolves model, temperature, and reasoningEffort for a specific usecase.
 *
 * Model resolution is delegated to `resolveModelForUseCase` so estimate-time
 * (PipelineJobOrchestrator.config.estimateCredits) and execute-time (this
 * function) share the identical priority chain. See
 * `usecase-model-resolver.ts` for the chain.
 */
export async function resolveUseCaseOverrides(
  config: AgentConfig,
  useCaseId: string
): Promise<{ model: string; temperature?: number; reasoningEffort?: ReasoningEffort }> {
  const overrides = config.useCaseOverrides?.[useCaseId];
  const model = await resolveModelForUseCase(useCaseId as UseCase, config);
  return {
    model,
    ...(overrides?.temperaturePreset && {
      temperature: TEMPERATURE_PRESETS[overrides.temperaturePreset].value,
    }),
    ...(overrides?.reasoningEffort && {
      reasoningEffort: overrides.reasoningEffort,
    }),
  };
}
