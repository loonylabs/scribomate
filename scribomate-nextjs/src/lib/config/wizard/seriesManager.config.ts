import {
  Dna,
  Lightbulb,
  ListOrdered,
} from 'lucide-react';
import type { WizardStepConfigMap, WizardDefinition } from './types';
import type { UseCase } from '@/shared/config/usecase.config';

/**
 * Series Manager step types
 * Matches the wizard progression: DNA → Ideas → Episodes
 */
export type SeriesManagerStep = 'dna' | 'ideas' | 'episodes';

/**
 * Ordered array of Series Manager steps
 */
export const SERIES_MANAGER_STEPS: readonly SeriesManagerStep[] = [
  'dna',
  'ideas',
  'episodes',
] as const;

/**
 * Step configuration for Series Manager wizard
 */
export const SERIES_MANAGER_STEP_CONFIG: WizardStepConfigMap<SeriesManagerStep> = {
  dna: {
    icon: Dna,
    labelKey: 'seriesManager.dna.label',
    descriptionKey: 'seriesManager.dna.description',
    label: 'Series DNA',
    description: 'Genre, Setting, Audience, Style & Theme',
  },
  ideas: {
    icon: Lightbulb,
    labelKey: 'seriesManager.ideas.label',
    descriptionKey: 'seriesManager.ideas.description',
    label: 'Episode Ideas',
    description: 'Generate and manage episode ideas',
  },
  episodes: {
    icon: ListOrdered,
    labelKey: 'seriesManager.episodes.label',
    descriptionKey: 'seriesManager.episodes.description',
    label: 'Episodes',
    description: 'Manage episode order and status',
  },
};

/**
 * Maps Series Manager steps to AI use cases for model selection
 */
export function seriesManagerStepToUseCase(step: SeriesManagerStep): UseCase | null {
  const mapping: Partial<Record<SeriesManagerStep, UseCase>> = {
    ideas: 'generate-series-ideas',
  };
  return mapping[step] ?? null;
}

/**
 * Complete Series Manager wizard definition
 */
export const SERIES_MANAGER_WIZARD: WizardDefinition<SeriesManagerStep> = {
  steps: SERIES_MANAGER_STEPS,
  config: SERIES_MANAGER_STEP_CONFIG,
  stepToUseCase: seriesManagerStepToUseCase,
  initialStep: 'dna',
  storageKey: 'seriesManager',
};
