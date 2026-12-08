// src/lib/hooks/sectionCreator/useSectionWizard.ts
/**
 * Wizard navigation and UI state hook for Section Creator
 * PURE UI STATE ONLY - no business data
 *
 * @since Hook Migration to Database Contexts:
 * - Migrated to use SectionContext for section navigation
 * - Sections now come from cnt_book_sections via SectionContext
 * - Wizard step state (currentStep) remains in JSONB as it's UI state
 */

import { useState, useCallback, useEffect } from 'react';
import { logger } from '@/lib/logging';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSection } from '@/lib/contexts/SectionContext';
import { judyEventBus } from '@/lib/judy/judyEventBus';
import type { WizardStep } from '@/types/ScribomateBookData';

// Active wizard steps (excludes 'rewrite' which is now in ContentDialog)
type ActiveWizardStep = 'beats' | 'drafts' | 'critique' | 'summary';

// Step order for navigation
// Note: 'rewrite' step removed - rewrite functionality is now integrated into ContentDialog
export const WIZARD_STEP_ORDER: ActiveWizardStep[] = ['beats', 'drafts', 'critique', 'summary'];

// Step icons mapping
export const WIZARD_STEP_ICONS: Record<ActiveWizardStep, string> = {
  beats: 'music',
  drafts: 'file-edit',
  critique: 'message-square',
  summary: 'book-open',
};

// Step labels (translation keys)
export const WIZARD_STEP_LABELS: Record<ActiveWizardStep, string> = {
  beats: 'sectionCreator.steps.beats',
  drafts: 'sectionCreator.steps.drafts',
  critique: 'sectionCreator.steps.critique',
  summary: 'sectionCreator.steps.summary',
};

export interface UseSectionWizardReturn {
  // Current step
  currentStep: WizardStep;

  // Navigation
  goToStep: (step: WizardStep) => void;
  nextStep: () => void;
  previousStep: () => void;
  canGoToPreviousStep: boolean;
  canGoToNextStep: boolean;

  // Step info
  currentStepIndex: number;
  totalSteps: number;
  isFirstStep: boolean;
  isLastStep: boolean;

  // Loading & Error
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  error: string | undefined;
  setError: (error: string | undefined) => void;
  clearError: () => void;

  // Reset
  resetWizard: () => void;
}

/**
 * Section Creator Wizard hook
 * Manages wizard navigation and UI state only
 * Business data is managed by useSectionCreator
 * Now uses SectionContext for section navigation
 */
export function useSectionWizard(
  onSectionChange?: (nextSectionId: string) => void
): UseSectionWizardReturn {
  // Get storage context for persisting step (UI state)
  const { data, updateData } = useScribomateBookStorage();

  // Get sections from SectionContext (database-backed)
  const { sections, currentSection } = useSection();

  // Local state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  // Current step from storage or default
  // Handle legacy 'rewrite' step - redirect to 'critique' which now contains rewrite functionality
  const storedStep = data?.ui?.sectionCreator?.currentStep || 'beats';
  const currentStep = storedStep === 'rewrite' ? 'critique' : storedStep;
  const currentStepIndex = WIZARD_STEP_ORDER.indexOf(currentStep as ActiveWizardStep);
  const totalSteps = WIZARD_STEP_ORDER.length;
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === totalSteps - 1;

  // Sync loading state from storage
  useEffect(() => {
    if (data?.ui?.sectionCreator?.isLoading !== undefined) {
      setIsLoading(data.ui.sectionCreator.isLoading);
    }
  }, [data?.ui?.sectionCreator?.isLoading]);

  // Sync error state from storage
  useEffect(() => {
    if (data?.ui?.sectionCreator?.error !== undefined) {
      setError(data.ui.sectionCreator.error);
    }
  }, [data?.ui?.sectionCreator?.error]);

  // Navigate to specific step
  const goToStep = useCallback((step: WizardStep) => {
    // Cast to check against active steps (legacy 'rewrite' step won't be included)
    if (!WIZARD_STEP_ORDER.includes(step as ActiveWizardStep)) {
      logger.warn('Invalid step', { context: 'useSectionWizard', metadata: { step } });
      return;
    }

    updateData(prev => ({
      ...prev,
      ui: {
        ...prev.ui,
        sectionCreator: {
          ...prev.ui.sectionCreator,
          currentStep: step,
        },
      },
    }));

    // Emit tour event for step-synchronized tour
    setTimeout(() => {
      judyEventBus.emitTourAction(`tour:sectioncreator:step:${step}`, { step });
    }, 0);

    logger.debug('Navigated to step', { context: 'useSectionWizard', metadata: { step } });
  }, [updateData]);

  // Listen for tour sync requests (when tour is restarted mid-flow)
  useEffect(() => {
    const unsubscribe = judyEventBus.on('tour:syncRequest', (event: { feature: string }) => {
      if (event.feature === 'section-creator') {
        // Emit current step to sync tour with UI
        judyEventBus.emitTourAction(`tour:sectioncreator:step:${currentStep}`, { step: currentStep });
      }
    });
    return unsubscribe;
  }, [currentStep]);

  // Navigate to next step
  const nextStep = useCallback(() => {
    if (isLastStep) {
      // At summary step - check if we should navigate to next section
      // Now using sections from SectionContext instead of JSONB
      const currentSectionId = currentSection?.id;

      if (currentSectionId && sections.length > 0) {
        const currentIndex = sections.findIndex(s => s.id === currentSectionId);

        if (currentIndex >= 0 && currentIndex < sections.length - 1) {
          // There's a next section
          const nextSection = sections[currentIndex + 1];

          if (onSectionChange) {
            onSectionChange(nextSection.id);
          }

          // Reset to beats step for new section
          goToStep('beats');
          return;
        }
      }

      // No next section or no callback - stay at summary
      logger.debug('At last section, staying at summary', { context: 'useSectionWizard' });
      return;
    }

    const nextStepIndex = currentStepIndex + 1;
    goToStep(WIZARD_STEP_ORDER[nextStepIndex]);
  }, [isLastStep, currentStepIndex, sections, currentSection, onSectionChange, goToStep]);

  // Navigate to previous step
  const previousStep = useCallback(() => {
    if (isFirstStep) {
      logger.debug('Already at first step', { context: 'useSectionWizard' });
      return;
    }

    const prevStepIndex = currentStepIndex - 1;
    goToStep(WIZARD_STEP_ORDER[prevStepIndex]);
  }, [isFirstStep, currentStepIndex, goToStep]);

  // Can navigate checks - could be enhanced with validation
  const canGoToPreviousStep = !isFirstStep;
  const canGoToNextStep = !isLastStep;

  // Clear error
  const clearError = useCallback(() => {
    setError(undefined);
    updateData(prev => ({
      ...prev,
      ui: {
        ...prev.ui,
        sectionCreator: {
          ...prev.ui.sectionCreator,
          error: undefined,
        },
      },
    }));
  }, [updateData]);

  // Reset wizard state
  const resetWizard = useCallback(() => {
    setIsLoading(false);
    setError(undefined);

    updateData(prev => ({
      ...prev,
      ui: {
        ...prev.ui,
        sectionCreator: {
          ...prev.ui.sectionCreator,
          currentStep: 'beats',
          isLoading: false,
          error: undefined,
        },
      },
    }));

    logger.debug('Wizard reset', { context: 'useSectionWizard' });
  }, [updateData]);

  return {
    // Current step
    currentStep,

    // Navigation
    goToStep,
    nextStep,
    previousStep,
    canGoToPreviousStep,
    canGoToNextStep,

    // Step info
    currentStepIndex,
    totalSteps,
    isFirstStep,
    isLastStep,

    // Loading & Error
    isLoading,
    setIsLoading,
    error,
    setError,
    clearError,

    // Reset
    resetWizard,
  };
}
