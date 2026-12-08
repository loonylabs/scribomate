/**
 * useTTIModelSelection Hook
 *
 * Lightweight hook for fetching and caching available t2image models.
 * No Context, no localStorage — fetches once on mount from /api/models.
 *
 * @since TTI Model Selection Feature
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ModelInfo, T2ImageCapabilities } from '@/shared/types/model-config.types';
import { calculateTTICreditsForModel, effectiveTTIPerImageDollars } from '@/lib/tti/ttiQuota';

import { apiFetch } from '@/lib/api/apiFetch';
export interface UseTTIModelSelectionReturn {
  /** Available t2image models */
  ttiModels: ModelInfo[];
  /** Loading state */
  isLoading: boolean;
  /** Default (cheapest) model */
  defaultModel: ModelInfo | null;
  /**
   * Calculate credits for a given model name.
   * @param referenceImageCount Number of reference images for this generation.
   *   Adds the per-reference surcharge for reference-priced models (FLUX.2);
   *   ignored for flat-priced models. Default 0.
   */
  getCreditsForModel: (modelName: string, referenceImageCount?: number) => number;
}

/**
 * Extract perImage pricing from a t2image model's capabilities
 */
function getPerImageDollars(model: ModelInfo): number {
  const caps = model.capabilities as T2ImageCapabilities | undefined;
  return caps?.pricing?.perImage ?? 0.039;
}

/**
 * Extract the per-reference-image surcharge (USD) from a model's capabilities.
 * 0 for flat-priced models (no `perReferenceImage`).
 */
function getPerReferenceImageDollars(model: ModelInfo): number {
  const caps = model.capabilities as T2ImageCapabilities | undefined;
  return caps?.pricing?.perReferenceImage ?? 0;
}

export function useTTIModelSelection(): UseTTIModelSelectionReturn {
  const [ttiModels, setTtiModels] = useState<ModelInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    (async () => {
      try {
        const response = await apiFetch('/api/models');
        if (!response.ok) {
          setIsLoading(false);
          return;
        }
        const data = await response.json();
        const models: ModelInfo[] = data.data || [];

        // Filter to t2image models only
        const t2imageModels = models.filter(
          (m: ModelInfo) => m.modelType === 't2image' && m.active
        );

        // Sort: cheapest first (highest costScore = cheapest)
        t2imageModels.sort((a: ModelInfo, b: ModelInfo) =>
          (b.costScore ?? 0) - (a.costScore ?? 0)
        );

        setTtiModels(t2imageModels);
      } catch {
        // Silently fail — fallback to empty models list
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  // Default model = the one with highest costScore (cheapest)
  const defaultModel = ttiModels.length > 0 ? ttiModels[0] : null;

  const getCreditsForModel = useCallback(
    (modelName: string, referenceImageCount = 0): number => {
      const model = ttiModels.find((m) => m.modelName === modelName);
      if (!model) {
        // Fallback: default pricing
        return calculateTTICreditsForModel();
      }
      // Reference-aware: FLUX.2 adds a per-reference surcharge. Mirrors the
      // worker's effectiveTTIPerImageDollars so the displayed price matches
      // the actual deduction for the current reference count.
      const perImageDollars = effectiveTTIPerImageDollars(
        {
          perImageDollars: getPerImageDollars(model),
          perReferenceImageDollars: getPerReferenceImageDollars(model),
        },
        referenceImageCount
      );
      return calculateTTICreditsForModel(perImageDollars);
    },
    [ttiModels]
  );

  return {
    ttiModels,
    isLoading,
    defaultModel,
    getCreditsForModel,
  };
}
