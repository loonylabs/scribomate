import type { ElementType } from 'react';
import type { UseCase } from '@/shared/config/usecase.config';

/**
 * Base configuration for a wizard step
 * Shared between Book Creator, Section Creator, and future wizards
 */
export interface WizardStepConfig {
  /** Lucide icon component for visual representation */
  icon: ElementType;

  /** i18n translation key for step label/title */
  labelKey: string;

  /** i18n translation key for step description/subtitle */
  descriptionKey: string;

  /** Optional hardcoded fallback label (if i18n key not found) */
  label?: string;

  /** Optional hardcoded fallback description (if i18n key not found) */
  description?: string;
}

/**
 * Generic type for step configuration maps
 * Maps step keys to their configurations
 *
 * @example
 * const config: WizardStepConfigMap<BookCreatorStep> = {
 *   genre: { icon: Sparkles, labelKey: 'genre.panel.title', ... },
 *   setting: { icon: MapPin, labelKey: 'setting.panel.title', ... },
 * };
 */
export type WizardStepConfigMap<TStep extends string> = Record<TStep, WizardStepConfig>;

/**
 * Complete wizard definition including steps, config, and useCase mapping
 */
export interface WizardDefinition<TStep extends string> {
  /** Ordered array of step keys */
  steps: readonly TStep[];

  /** Configuration for each step */
  config: WizardStepConfigMap<TStep>;

  /** Maps step to AI use case (for model selection) */
  stepToUseCase: (step: TStep) => UseCase | null;

  /** Initial/default step */
  initialStep: TStep;

  /** Storage key for persisting wizard state */
  storageKey: string;
}

/**
 * Helper to get step index (1-based for display)
 */
export function getStepIndex<TStep extends string>(
  steps: readonly TStep[],
  currentStep: TStep
): number {
  return steps.indexOf(currentStep) + 1;
}

/**
 * Helper to get step config with type safety
 */
export function getStepConfig<TStep extends string>(
  config: WizardStepConfigMap<TStep>,
  step: TStep
): WizardStepConfig {
  return config[step];
}
