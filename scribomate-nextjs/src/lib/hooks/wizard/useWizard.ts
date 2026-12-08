'use client';

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { logger } from '@/lib/logging';
import { judyEventBus } from '@/lib/judy/judyEventBus';

/**
 * Configuration for the generic wizard hook
 *
 * @template TStep - Union type of wizard steps (e.g., 'genre' | 'setting' | 'plot')
 */
export interface UseWizardConfig<TStep extends string> {
  /**
   * Ordered array of wizard steps
   * @example ['genre', 'setting', 'plot']
   */
  steps: readonly TStep[];

  /**
   * Initial/default step (falls back to steps[0])
   */
  initialStep?: TStep;

  /**
   * Storage key in ScribomateBookStorage.ui for persisting currentStep
   * @example 'bookCreator' -> data.ui.bookCreator.currentStep
   */
  storageKey?: string;

  /**
   * Callback fired when step changes
   */
  onStepChange?: (step: TStep, previousStep: TStep) => void;

  /**
   * Callback fired when nextStep() is called on last step
   * Useful for wizard completion or section navigation
   */
  onComplete?: () => void;

  /**
   * Tour event configuration for step-synchronized Judy tours
   * @example { prefix: 'tour:sectioncreator:step:', feature: 'section-creator' }
   */
  tourConfig?: {
    /** Event prefix for tour step events (e.g., 'tour:sectioncreator:step:') */
    prefix: string;
    /** Feature name for tour:syncRequest filtering */
    feature: string;
  };
}

/**
 * Return type for the useWizard hook
 */
export interface UseWizardReturn<TStep extends string> {
  // ========== NAVIGATION ==========
  /** Current active step */
  currentStep: TStep;

  /** Navigate to specific step */
  goToStep: (step: TStep) => void;

  /** Navigate to next step (triggers onComplete if at end) */
  nextStep: () => void;

  /** Navigate to previous step */
  previousStep: () => void;

  // ========== STEP INFO ==========
  /** Zero-based index of current step */
  currentStepIndex: number;

  /** Total number of steps */
  totalSteps: number;

  /** True if at first step */
  isFirstStep: boolean;

  /** True if at last step */
  isLastStep: boolean;

  /** True if can navigate backward */
  canGoBack: boolean;

  /** True if can navigate forward */
  canGoForward: boolean;

  // ========== LOADING STATE ==========
  /** Global loading state */
  isLoading: boolean;

  /** Set global loading state */
  setIsLoading: (loading: boolean) => void;

  /** Per-step loading states */
  stepLoading: Record<TStep, boolean>;

  /** Set loading for specific step */
  setStepLoading: (step: TStep, loading: boolean) => void;

  /** True if any step is currently loading */
  isAnyLoading: boolean;

  // ========== ERROR STATE ==========
  /** Current error (string or Error object) */
  error: Error | string | null;

  /** Set error state */
  setError: (error: Error | string | null) => void;

  /** Clear error state */
  clearError: () => void;

  // ========== RESET ==========
  /** Reset wizard to initial step, clear loading/error */
  reset: () => void;
}

/**
 * Generic wizard navigation hook
 *
 * Manages step state, navigation, loading, and error handling for multi-step wizards.
 * Designed to be composed with domain-specific hooks (useBookCreator, useSectionWizard).
 *
 * @template TStep - Union type of wizard steps
 *
 * @example Basic usage
 * ```ts
 * const wizard = useWizard({
 *   steps: ['genre', 'setting', 'plot'] as const,
 *   initialStep: 'genre',
 * });
 *
 * // Navigate
 * wizard.nextStep();
 * wizard.goToStep('plot');
 *
 * // Track loading
 * wizard.setStepLoading('genre', true);
 * await generateGenre();
 * wizard.setStepLoading('genre', false);
 * ```
 *
 * @example With storage persistence
 * ```ts
 * const wizard = useWizard({
 *   steps: BOOK_CREATOR_STEPS,
 *   initialStep: 'bookType',
 *   storageKey: 'bookCreator', // Persists to data.ui.bookCreator.currentStep
 *   onStepChange: (step) => analytics.track('step_changed', { step }),
 *   onComplete: () => router.push('/section-creator'),
 * });
 * ```
 */
export function useWizard<TStep extends string>(
  config: UseWizardConfig<TStep>
): UseWizardReturn<TStep> {
  const { steps, initialStep, storageKey, onStepChange, onComplete, tourConfig } = config;

  // Validate config
  if (steps.length === 0) {
    throw new Error('useWizard: steps array cannot be empty');
  }

  const defaultStep = initialStep ?? steps[0];
  const { data, updateData } = useScribomateBookStorage();

  // Track if we've done initial sync from storage
  const initialSyncDone = useRef(false);

  // ========== STEP STATE ==========
  const [currentStep, setCurrentStepState] = useState<TStep>(defaultStep);

  // Sync from storage on mount (if storageKey provided)
  useEffect(() => {
    if (storageKey && data?.ui && !initialSyncDone.current) {
      const storedStep = (data.ui as Record<string, { currentStep?: string }>)[storageKey]?.currentStep as TStep | undefined;
      if (storedStep && steps.includes(storedStep)) {
        setCurrentStepState(storedStep);
      }
      initialSyncDone.current = true;
    }
  }, [storageKey, data?.ui, steps]);

  // Navigate to step with optional persistence
  const goToStep = useCallback((step: TStep) => {
    if (!steps.includes(step)) {
      logger.warn('Invalid step', { context: 'useWizard', metadata: { step, validSteps: steps.join(', ') } });
      return;
    }

    const previousStep = currentStep;
    setCurrentStepState(step);

    // Persist to storage if configured
    if (storageKey) {
      updateData((prev) => {
        const currentUi = prev.ui ?? {};
        const currentStorageData = (currentUi as Record<string, unknown>)[storageKey];
        const storageDataObject = typeof currentStorageData === 'object' && currentStorageData !== null
          ? currentStorageData
          : {};

        return {
          ...prev,
          ui: {
            ...currentUi,
            [storageKey]: {
              ...storageDataObject,
              currentStep: step,
            },
          },
        };
      });
    }

    // Notify listener
    if (onStepChange && step !== previousStep) {
      onStepChange(step, previousStep);
    }

    // Emit tour event for step-synchronized tours
    if (tourConfig) {
      setTimeout(() => {
        judyEventBus.emitTourAction(`${tourConfig.prefix}${step}`, { step });
      }, 0);
    }
  }, [steps, currentStep, storageKey, updateData, onStepChange, tourConfig]);

  // ========== COMPUTED STEP INFO ==========
  const currentStepIndex = useMemo(() => steps.indexOf(currentStep), [steps, currentStep]);
  const totalSteps = steps.length;
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === steps.length - 1;
  const canGoBack = !isFirstStep;
  const canGoForward = !isLastStep;

  // ========== TOUR SYNC ==========
  // Listen for tour sync requests (when tour is restarted mid-flow)
  useEffect(() => {
    if (!tourConfig) return;

    const unsubscribe = judyEventBus.on('tour:syncRequest', (event: { feature: string }) => {
      if (event.feature === tourConfig.feature) {
        // Emit current step to sync tour with UI
        judyEventBus.emitTourAction(`${tourConfig.prefix}${currentStep}`, { step: currentStep });
      }
    });
    return unsubscribe;
  }, [tourConfig, currentStep]);

  // ========== NAVIGATION ==========
  const nextStep = useCallback(() => {
    if (isLastStep) {
      onComplete?.();
      return;
    }
    const nextIndex = currentStepIndex + 1;
    if (nextIndex < steps.length) {
      goToStep(steps[nextIndex]);
    }
  }, [isLastStep, currentStepIndex, steps, goToStep, onComplete]);

  const previousStep = useCallback(() => {
    const prevIndex = currentStepIndex - 1;
    if (prevIndex >= 0) {
      goToStep(steps[prevIndex]);
    }
  }, [currentStepIndex, steps, goToStep]);

  // ========== LOADING STATE ==========
  const [isLoading, setIsLoading] = useState(false);

  // Per-step loading map
  const [stepLoading, setStepLoadingState] = useState<Record<TStep, boolean>>(() => {
    const initial = {} as Record<TStep, boolean>;
    for (const step of steps) {
      initial[step] = false;
    }
    return initial;
  });

  const setStepLoading = useCallback((step: TStep, loading: boolean) => {
    setStepLoadingState(prev => ({ ...prev, [step]: loading }));
  }, []);

  const isAnyLoading = useMemo(() => {
    return isLoading || Object.values(stepLoading).some(Boolean);
  }, [isLoading, stepLoading]);

  // ========== ERROR STATE ==========
  const [error, setError] = useState<Error | string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // ========== RESET ==========
  const reset = useCallback(() => {
    goToStep(defaultStep);
    setIsLoading(false);
    setStepLoadingState(() => {
      const initial = {} as Record<TStep, boolean>;
      for (const step of steps) {
        initial[step] = false;
      }
      return initial;
    });
    setError(null);
  }, [defaultStep, goToStep, steps]);

  return {
    // Navigation
    currentStep,
    goToStep,
    nextStep,
    previousStep,

    // Step info
    currentStepIndex,
    totalSteps,
    isFirstStep,
    isLastStep,
    canGoBack,
    canGoForward,

    // Loading
    isLoading,
    setIsLoading,
    stepLoading,
    setStepLoading,
    isAnyLoading,

    // Error
    error,
    setError,
    clearError,

    // Reset
    reset,
  };
}
