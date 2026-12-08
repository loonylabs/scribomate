import {
  BookOpen,
  Sparkles,
  Globe,
  MapPin,
  Target,
  FileText,
  Pen,
  UserCircle,
  Users,
  Check,
} from 'lucide-react';
import type { WizardStepConfigMap, WizardDefinition } from './types';
import type { UseCase } from '@/shared/config/usecase.config';

/**
 * Book Creator step types
 * Matches the wizard progression from book type to review
 *
 * WorldLore step establishes world-level consistency for series.
 * It appears after Genre and before Setting.
 */
export type BookCreatorStep =
  | 'bookType'
  | 'genre'
  | 'worldLore'
  | 'setting'
  | 'audience'
  | 'plot'
  | 'narrative'
  | 'style'
  | 'character'
  | 'section'
  | 'review';

/**
 * Ordered array of Book Creator steps
 * Defines the wizard progression
 *
 * WorldLore step comes after Genre to establish world rules before Setting.
 */
export const BOOK_CREATOR_STEPS: readonly BookCreatorStep[] = [
  'bookType',
  'genre',
  'worldLore',
  'setting',
  'audience',
  'plot',
  'narrative',
  'style',
  'character',
  'section',
  'review',
] as const;

/**
 * Step configuration for Book Creator wizard
 * Defines icons and i18n keys for each step
 */
export const BOOK_CREATOR_STEP_CONFIG: WizardStepConfigMap<BookCreatorStep> = {
  bookType: {
    icon: BookOpen,
    labelKey: 'bookType.panel.title',
    descriptionKey: 'bookType.step.description',
    label: 'Book Type',
    description: 'Choose your book type',
  },
  genre: {
    icon: Sparkles,
    labelKey: 'genre.panel.title',
    descriptionKey: 'genre.step.description',
    label: 'Genre',
    description: 'Select your genre',
  },
  worldLore: {
    icon: Globe,
    labelKey: 'worldLore.panel.title',
    descriptionKey: 'worldLore.step.description',
    label: 'World Lore',
    description: 'Define your world rules',
  },
  setting: {
    icon: MapPin,
    labelKey: 'setting.panel.title',
    descriptionKey: 'setting.step.description',
    label: 'Setting',
    description: 'Define your setting',
  },
  audience: {
    icon: Target,
    labelKey: 'audience.panel.title',
    descriptionKey: 'audience.step.description',
    label: 'Audience',
    description: 'Identify your audience',
  },
  plot: {
    icon: FileText,
    labelKey: 'plot.panel.title',
    descriptionKey: 'plot.step.description',
    label: 'Plot',
    description: 'Develop your plot',
  },
  narrative: {
    icon: Pen,
    labelKey: 'narrative.panel.title',
    descriptionKey: 'narrative.step.description',
    label: 'Narrative',
    description: 'Choose your narrative style',
  },
  style: {
    icon: Pen,
    labelKey: 'style.panel.title',
    descriptionKey: 'style.step.description',
    label: 'Style',
    description: 'Define your writing style',
  },
  character: {
    icon: UserCircle,
    labelKey: 'character.panel.title',
    descriptionKey: 'character.step.description',
    label: 'Characters',
    description: 'Create your characters',
  },
  section: {
    icon: Users,
    labelKey: 'section.panel.title',
    descriptionKey: 'section.step.description',
    label: 'Sections',
    description: 'Plan your sections',
  },
  review: {
    icon: Check,
    labelKey: 'bookCreator.review.label',
    descriptionKey: 'bookCreator.review.description',
    label: 'Review',
    description: 'Review your book setup',
  },
};

/**
 * Maps Book Creator steps to AI use cases for model selection
 */
/** Steps that have AI use cases (excludes non-AI steps like bookType and review) */
type AIBookCreatorStep = Exclude<BookCreatorStep, 'bookType' | 'review'>;

export function bookCreatorStepToUseCase(step: BookCreatorStep): UseCase | null {
  const mapping: Record<AIBookCreatorStep, UseCase> = {
    genre: 'generate-genre',
    worldLore: 'generate-world-lore',
    setting: 'generate-setting',
    audience: 'generate-audience',
    plot: 'generate-plot',
    narrative: 'generate-narrative',
    style: 'generate-style',
    character: 'generate-character',
    section: 'generate-section',
  };
  return (mapping as Partial<Record<BookCreatorStep, UseCase>>)[step] ?? null;
}

/**
 * Complete Book Creator wizard definition
 */
export const BOOK_CREATOR_WIZARD: WizardDefinition<BookCreatorStep> = {
  steps: BOOK_CREATOR_STEPS,
  config: BOOK_CREATOR_STEP_CONFIG,
  stepToUseCase: bookCreatorStepToUseCase,
  initialStep: 'bookType',
  storageKey: 'bookCreator',
};
