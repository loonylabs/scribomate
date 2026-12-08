// src/lib/hooks/bookCreator/useBookCreatorWizard.ts
/**
 * UI State hook for BookCreator wizard
 * Manages navigation, loading, and error states
 *
 * This hook follows the pattern established by useSectionWizard:
 * - Provides state setters that can be passed to operations hook via config
 * - Handles navigation with storage persistence
 * - Emits tour events for onboarding synchronization
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { judyEventBus } from '@/lib/judy/judyEventBus';
import {
  type BookCreatorStep,
  type LoadingMap,
  type UseBookCreatorWizardReturn,
  STEP_ORDER,
  EMPTY_LOADING,
} from './types';

/**
 * BookCreator Wizard hook
 * Manages UI state: navigation, loading, and error
 *
 * Usage:
 * ```typescript
 * const wizard = useBookCreatorWizard();
 *
 * // Pass setters to operations hook
 * const operations = useBookCreatorOperations({
 *   setIsLoading: wizard.setIsLoading,
 *   setError: wizard.setError,
 * });
 * ```
 */
export function useBookCreatorWizard(): UseBookCreatorWizardReturn {
  const { data: storageData, updateData } = useScribomateBookStorage();

  // ============================================================================
  // Navigation State
  // ============================================================================

  const [currentStep, setCurrentStepLocal] = useState<BookCreatorStep>('bookType');

  // Sync current step from storage on mount (handles browser refresh)
  useEffect(() => {
    if (storageData?.ui?.bookCreator?.currentStep) {
      setCurrentStepLocal(storageData.ui.bookCreator.currentStep);
    }
  }, [storageData?.ui?.bookCreator?.currentStep]);

  // Listen for tour sync requests (when tour is restarted mid-flow)
  useEffect(() => {
    const unsubscribe = judyEventBus.on('tour:syncRequest', (event: { feature: string }) => {
      if (event.feature === 'book-creator') {
        // Emit current step to sync tour with UI
        judyEventBus.emitTourAction(`tour:bookcreator:step:${currentStep}`, { step: currentStep });
      }
    });
    return unsubscribe;
  }, [currentStep]);

  // ============================================================================
  // Loading & Error State
  // ============================================================================

  const [isLoading, setIsLoading] = useState<LoadingMap>(EMPTY_LOADING);
  const [error, setError] = useState<Error | null>(null);

  // Computed: check if any step is loading
  const isAnyLoading = useMemo(
    () => Object.values(isLoading).some(Boolean),
    [isLoading]
  );

  // ============================================================================
  // Computed Navigation Values
  // ============================================================================

  const currentStepIndex = STEP_ORDER.indexOf(currentStep);
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === STEP_ORDER.length - 1;

  // ============================================================================
  // Navigation Actions
  // ============================================================================

  /**
   * Set current step with storage persistence and tour event emission
   */
  const setCurrentStep = useCallback((step: BookCreatorStep) => {
    setCurrentStepLocal(step);

    // Persist to storage
    updateData(prev => ({
      ...prev,
      ui: {
        ...prev.ui,
        bookCreator: {
          ...prev.ui.bookCreator,
          currentStep: step,
        },
      },
    }));

    // Emit tour event for step-synchronized tour (like Story Spark)
    setTimeout(() => {
      judyEventBus.emitTourAction(`tour:bookcreator:step:${step}`, { step });
    }, 0);
  }, [updateData]);

  /**
   * Navigate to next step (with bounds checking)
   */
  const goToNextStep = useCallback(() => {
    if (!isLastStep) {
      setCurrentStep(STEP_ORDER[currentStepIndex + 1]);
    }
  }, [currentStepIndex, isLastStep, setCurrentStep]);

  /**
   * Navigate to previous step (with bounds checking)
   */
  const goToPreviousStep = useCallback(() => {
    if (!isFirstStep) {
      setCurrentStep(STEP_ORDER[currentStepIndex - 1]);
    }
  }, [currentStepIndex, isFirstStep, setCurrentStep]);

  // ============================================================================
  // Return
  // ============================================================================

  return {
    // Navigation state
    currentStep,
    currentStepIndex,
    isFirstStep,
    isLastStep,

    // Navigation actions
    setCurrentStep,
    goToNextStep,
    goToPreviousStep,

    // Loading/Error state (exposed for operations hook via config)
    isLoading,
    setIsLoading,
    isAnyLoading,
    error,
    setError,
  };
}

export default useBookCreatorWizard;
