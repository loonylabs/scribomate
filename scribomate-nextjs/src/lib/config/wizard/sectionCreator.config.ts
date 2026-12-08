import {
  Music,
  FileEdit,
  BookOpen,
} from 'lucide-react';
import type { WizardStepConfigMap, WizardDefinition } from './types';
import type { UseCase } from '@/shared/config/usecase.config';

/**
 * Section Creator wizard step types
 * Note: 'critique' is no longer a wizard step - it's available on-demand
 * via ContentDialog when viewing drafts (Editorial Suite).
 * 'rewrite' is also not a wizard step, but an action within ContentDialog.
 */
export type SectionCreatorStep = 'beats' | 'drafts' | 'summary';

/**
 * Ordered array of Section Creator steps
 * Defines the wizard progression: Beats → Drafts → Summary
 * Note: Critique is now on-demand via ContentDialog, not a wizard step
 */
export const SECTION_CREATOR_STEPS: readonly SectionCreatorStep[] = [
  'beats',
  'drafts',
  'summary',
] as const;

/**
 * Step configuration for Section Creator wizard
 * Defines icons and i18n keys for each step
 */
export const SECTION_CREATOR_STEP_CONFIG: WizardStepConfigMap<SectionCreatorStep> = {
  beats: {
    icon: Music,
    labelKey: 'sectionCreator.steps.beats.label',
    descriptionKey: 'sectionCreator.steps.beats.description',
    label: 'Story Beats',
    description: 'Define key story moments',
  },
  drafts: {
    icon: FileEdit,
    labelKey: 'sectionCreator.steps.drafts.label',
    descriptionKey: 'sectionCreator.steps.drafts.description',
    label: 'Draft',
    description: 'Generate initial content',
  },
  summary: {
    icon: BookOpen,
    labelKey: 'sectionCreator.steps.summary.label',
    descriptionKey: 'sectionCreator.steps.summary.description',
    label: 'Summary',
    description: 'Section summary',
  },
};

/**
 * Maps Section Creator steps to AI use cases for model selection
 */
export function sectionCreatorStepToUseCase(step: SectionCreatorStep): UseCase {
  const mapping: Record<SectionCreatorStep, UseCase> = {
    beats: 'generate-beats',
    drafts: 'generate-drafts',
    summary: 'generate-summary',
  };
  return mapping[step];
}

/**
 * Complete Section Creator wizard definition
 */
export const SECTION_CREATOR_WIZARD: WizardDefinition<SectionCreatorStep> = {
  steps: SECTION_CREATOR_STEPS,
  config: SECTION_CREATOR_STEP_CONFIG,
  stepToUseCase: sectionCreatorStepToUseCase,
  initialStep: 'beats',
  storageKey: 'sectionCreator',
};
