// src/lib/hooks/bookCreator/useOverrideConsumption.ts
'use client';

/**
 * useOverrideConsumption Hook
 *
 * Tracks which wizard steps have had their whiteboard overrides "consumed"
 * (i.e., used for AI generation). Once consumed, subsequent generations
 * will use the user's custom prompt instead of the override.
 *
 * This matches the behavior of the old React Native frontend's
 * useBookGenerationWithOverrides hook.
 *
 * @see Story 6.1: Prompt Override System in BookCreator
 */

import { useState, useCallback, useMemo } from 'react';
import { logger } from '@/lib/logging';
import type { BookCreatorStep } from './useBookCreator';

/**
 * State for tracking override consumption per step
 */
interface OverrideConsumptionState {
  /** Steps that have been marked as overridden (have whiteboard data) */
  isOverridden: Record<string, boolean>;
  /** Steps where the override has been consumed (used for generation) */
  overrideConsumed: Record<string, boolean>;
}

/**
 * Hook return type
 */
export interface UseOverrideConsumptionResult {
  /** Current consumption state */
  state: OverrideConsumptionState;

  /** Mark a step as having an override available */
  markStepOverridden: (step: string) => void;

  /** Mark an override as consumed (used for generation) */
  consumeOverride: (step: string) => void;

  /** Check if a step's override has been consumed */
  isOverrideConsumed: (step: string) => boolean;

  /** Check if a step is currently using its override (not yet consumed) */
  isUsingOverride: (step: string) => boolean;

  /** Reset all consumption state */
  resetConsumption: () => void;

  /** Get the effective prompt - override if not consumed, otherwise user prompt */
  getEffectivePrompt: (step: string, userPrompt: string, overridePrompt: string | undefined) => string;
}

const INITIAL_STATE: OverrideConsumptionState = {
  isOverridden: {},
  overrideConsumed: {},
};

/**
 * useOverrideConsumption Hook
 *
 * Usage:
 * ```typescript
 * const { consumeOverride, isUsingOverride, getEffectivePrompt } = useOverrideConsumption();
 *
 * // Before generating:
 * const promptToUse = getEffectivePrompt(currentStep, userPrompt, overridePrompt);
 *
 * // After generation completes:
 * consumeOverride(currentStep);
 * ```
 */
export function useOverrideConsumption(): UseOverrideConsumptionResult {
  const [state, setState] = useState<OverrideConsumptionState>(INITIAL_STATE);

  /**
   * Mark a step as having an override available
   */
  const markStepOverridden = useCallback((step: string) => {
    setState(prev => ({
      ...prev,
      isOverridden: {
        ...prev.isOverridden,
        [step]: true,
      },
    }));
  }, []);

  /**
   * Mark an override as consumed (used for generation)
   */
  const consumeOverride = useCallback((step: string) => {
    logger.debug('Consuming override for step', { context: 'useOverrideConsumption', metadata: { step } });
    setState(prev => ({
      ...prev,
      overrideConsumed: {
        ...prev.overrideConsumed,
        [step]: true,
      },
    }));
  }, []);

  /**
   * Check if a step's override has been consumed
   */
  const isOverrideConsumed = useCallback((step: string): boolean => {
    return state.overrideConsumed[step] ?? false;
  }, [state.overrideConsumed]);

  /**
   * Check if a step is currently using its override (has override AND not consumed)
   */
  const isUsingOverride = useCallback((step: string): boolean => {
    return (state.isOverridden[step] ?? false) && !(state.overrideConsumed[step] ?? false);
  }, [state.isOverridden, state.overrideConsumed]);

  /**
   * Reset all consumption state
   */
  const resetConsumption = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  /**
   * Get the effective prompt to use for generation
   * Returns override if available and not consumed, otherwise returns user prompt
   */
  const getEffectivePrompt = useCallback((
    step: string,
    userPrompt: string,
    overridePrompt: string | undefined
  ): string => {
    // If no override, use user prompt
    if (!overridePrompt) {
      return userPrompt;
    }

    // If override is consumed, use user prompt
    if (state.overrideConsumed[step]) {
      logger.debug('Override consumed, using user prompt', { context: 'useOverrideConsumption', metadata: { step } });
      return userPrompt;
    }

    // Use override prompt (first generation with whiteboard data)
    logger.debug('Using override prompt', { context: 'useOverrideConsumption', metadata: { step } });
    return overridePrompt;
  }, [state.overrideConsumed]);

  return {
    state,
    markStepOverridden,
    consumeOverride,
    isOverrideConsumed,
    isUsingOverride,
    resetConsumption,
    getEffectivePrompt,
  };
}

export default useOverrideConsumption;
