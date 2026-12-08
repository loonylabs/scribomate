/**
 * Section Wizard Domain — Execution Configuration
 *
 * maxTokens, retries, retryTier for section creator use cases
 * (those extending SectionCreatorBaseUseCase: beats, drafts, critique, rewrite, summary).
 * Frontend model availability lives in model-availability.config.ts.
 */
import type { UseCaseExecConfig } from './model-availability.config';

export type SectionWizardUseCase =
  | 'generate-beats'
  | 'generate-drafts'
  | 'generate-critique'
  | 'generate-rewrite'
  | 'generate-summary';

export const SECTION_WIZARD_EXEC_CONFIG: Record<SectionWizardUseCase, UseCaseExecConfig> = {
  'generate-beats': { maxTokens: 16384, retries: 2 },
  'generate-drafts': { maxTokens: 16384, retries: 2 },
  'generate-critique': { maxTokens: 16384, retries: 2 },
  'generate-rewrite': { maxTokens: 16384, retries: 2 },
  'generate-summary': { maxTokens: 16384 },
};
