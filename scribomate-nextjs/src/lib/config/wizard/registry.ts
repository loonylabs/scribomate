/**
 * Wizard Registry
 *
 * Central registry of all wizard definitions in the application.
 * Provides type-safe access to wizard configurations and common utilities.
 */

import { BOOK_CREATOR_WIZARD, type BookCreatorStep } from './bookCreator.config';
import { SECTION_CREATOR_WIZARD, type SectionCreatorStep } from './sectionCreator.config';
import { SERIES_MANAGER_WIZARD, type SeriesManagerStep } from './seriesManager.config';
import type { WizardDefinition } from './types';

/**
 * All available wizard types
 */
export type WizardType = 'bookCreator' | 'sectionCreator' | 'seriesManager';

/**
 * Union of all wizard step types
 */
export type AnyWizardStep = BookCreatorStep | SectionCreatorStep | SeriesManagerStep;

/**
 * Central registry of all wizard definitions
 * Note: Using 'as const' for type inference, not constrained to WizardDefinition<string>
 * to preserve specific step type information
 */
export const WIZARD_REGISTRY = {
  bookCreator: BOOK_CREATOR_WIZARD,
  sectionCreator: SECTION_CREATOR_WIZARD,
  seriesManager: SERIES_MANAGER_WIZARD,
} as const;

/**
 * Get a wizard definition by type
 *
 * @example
 * const wizard = getWizardDefinition('bookCreator');
 * console.log(wizard.steps); // ['bookType', 'genre', ...]
 */
export function getWizardDefinition<T extends WizardType>(
  wizardType: T
): typeof WIZARD_REGISTRY[T] {
  return WIZARD_REGISTRY[wizardType];
}

/**
 * Check if a step is valid for a given wizard
 *
 * @example
 * isValidStep('bookCreator', 'genre'); // true
 * isValidStep('bookCreator', 'beats'); // false
 */
export function isValidStep(wizardType: WizardType, step: string): boolean {
  const wizard = WIZARD_REGISTRY[wizardType];
  return (wizard.steps as readonly string[]).includes(step);
}

/**
 * Get the next step in a wizard
 * Returns undefined if at last step
 *
 * @example
 * getNextStep('bookCreator', 'genre'); // 'setting'
 * getNextStep('bookCreator', 'review'); // undefined
 */
export function getNextStep<T extends string>(
  wizard: WizardDefinition<T>,
  currentStep: T
): T | undefined {
  const currentIndex = wizard.steps.indexOf(currentStep);
  if (currentIndex < 0 || currentIndex >= wizard.steps.length - 1) {
    return undefined;
  }
  return wizard.steps[currentIndex + 1];
}

/**
 * Get the previous step in a wizard
 * Returns undefined if at first step
 *
 * @example
 * getPreviousStep('bookCreator', 'setting'); // 'genre'
 * getPreviousStep('bookCreator', 'bookType'); // undefined
 */
export function getPreviousStep<T extends string>(
  wizard: WizardDefinition<T>,
  currentStep: T
): T | undefined {
  const currentIndex = wizard.steps.indexOf(currentStep);
  if (currentIndex <= 0) {
    return undefined;
  }
  return wizard.steps[currentIndex - 1];
}

/**
 * Check if a step is the first step in a wizard
 */
export function isFirstStep<T extends string>(
  wizard: WizardDefinition<T>,
  step: T
): boolean {
  return wizard.steps[0] === step;
}

/**
 * Check if a step is the last step in a wizard
 */
export function isLastStep<T extends string>(
  wizard: WizardDefinition<T>,
  step: T
): boolean {
  return wizard.steps[wizard.steps.length - 1] === step;
}

/**
 * Get step progress as a fraction (0-1)
 *
 * @example
 * getStepProgress('bookCreator', 'genre'); // 0.2 (2nd of 10 steps)
 */
export function getStepProgress<T extends string>(
  wizard: WizardDefinition<T>,
  step: T
): number {
  const index = wizard.steps.indexOf(step);
  if (index < 0) return 0;
  return (index + 1) / wizard.steps.length;
}
