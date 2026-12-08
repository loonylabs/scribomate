// Types
export type { WizardStepConfig, WizardStepConfigMap, WizardDefinition } from './types';
export { getStepIndex, getStepConfig } from './types';

// Book Creator
export type { BookCreatorStep } from './bookCreator.config';
export {
  BOOK_CREATOR_STEPS,
  BOOK_CREATOR_STEP_CONFIG,
  BOOK_CREATOR_WIZARD,
  bookCreatorStepToUseCase,
} from './bookCreator.config';

// Section Creator
export type { SectionCreatorStep } from './sectionCreator.config';
export {
  SECTION_CREATOR_STEPS,
  SECTION_CREATOR_STEP_CONFIG,
  SECTION_CREATOR_WIZARD,
  sectionCreatorStepToUseCase,
} from './sectionCreator.config';

// Series Manager
export type { SeriesManagerStep } from './seriesManager.config';
export {
  SERIES_MANAGER_STEPS,
  SERIES_MANAGER_STEP_CONFIG,
  SERIES_MANAGER_WIZARD,
  seriesManagerStepToUseCase,
} from './seriesManager.config';

// Registry
export type { WizardType, AnyWizardStep } from './registry';
export {
  WIZARD_REGISTRY,
  getWizardDefinition,
  isValidStep,
  getNextStep,
  getPreviousStep,
  isFirstStep,
  isLastStep,
  getStepProgress,
} from './registry';
