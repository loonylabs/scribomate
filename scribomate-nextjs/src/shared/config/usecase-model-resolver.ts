/**
 * UseCase Model Resolver — Single Source of Truth (SOT)
 *
 * Pure helper that resolves the LLM model for a given UseCase based on a
 * layered override chain. Both estimate-time and execute-time MUST funnel
 * through this helper so the parent's pre-flight reservation can never
 * undersize the sum of per-child reservations.
 *
 * Priority (highest first):
 *   1. `useCaseOverrides[useCase].model` — per-UseCase user choice
 *   2. `contentModel`                    — pipeline-wide override (legacy)
 *   3. DB-resolved model for `tierOverride` (if given) or the use case's
 *      default `SimpleTier` (via `ModelConfigService.getDefaultModelForTier`)
 *
 * `tierOverride` lets a cost-sensitive caller (e.g. the Illustrated-Book-Lite
 * pipeline) force a cheaper tier than the UseCase's central default while still
 * going through this single resolution path (keeps estimate/execute symmetric
 * and tier-based — no hardcoded model names).
 *
 * Async since the 20260509 tier+display refactor: concrete model names
 * live in `cfg_models.tier`, not in code constants. The cache layer
 * (`getModelConfigCached`) keeps this practically zero-cost after the
 * first call.
 *
 * @see scribomate-nextjs/docs/architecture/credit-reservation-flow.md
 */

import {
  getDefaultTierForUseCase,
  type UseCase,
} from './model-availability.config';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { getModelConfigCached } from '@/lib/quota/model-config-cache';

/**
 * Subset of pipeline `input.options` / `AgentConfig` that's relevant for
 * model resolution. Both call sites (estimate, execute) pass an object
 * conforming to this shape.
 */
export interface ModelResolutionContext {
  /**
   * Per-UseCase override map. Only the `model` field is consumed here;
   * sibling fields (`temperaturePreset`, `reasoningEffort`, …) on the
   * value object are accepted via TypeScript structural typing — callers
   * pass their full override object in unchanged.
   */
  useCaseOverrides?: Record<string, { model?: string } | undefined>;
  /** Pipeline-wide single-model override (legacy fallback layer). */
  contentModel?: string;
}

/**
 * Resolve the model name for a given UseCase via the documented priority chain.
 *
 * @returns A non-empty model name. Throws if no active model holds the use case's default tier slot.
 */
export async function resolveModelForUseCase(
  useCase: UseCase,
  ctx: ModelResolutionContext | undefined,
  tierOverride?: SimpleTier,
): Promise<string> {
  const overrideModel = ctx?.useCaseOverrides?.[useCase]?.model;
  if (overrideModel) return overrideModel;
  if (ctx?.contentModel) return ctx.contentModel;

  const tier = tierOverride ?? getDefaultTierForUseCase(useCase);
  const service = await getModelConfigCached();
  const modelName = await service.getDefaultModelForTier('llm', tier);
  if (!modelName) {
    throw new Error(
      `No active LLM model found for tier '${tier}' (use case: '${useCase}'). ` +
      `Check cfg_models — exactly one row per (model_type='llm', tier) must have active=true.`
    );
  }
  return modelName;
}
