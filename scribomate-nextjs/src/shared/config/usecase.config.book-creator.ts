/**
 * Book Creator Domain — Execution Configuration
 *
 * maxTokens, retries, retryTier for book-creator and series-manager use cases
 * (all those extending BookCreatorBaseUseCase).
 * Frontend model availability lives in model-availability.config.ts.
 */
import type { UseCaseExecConfig } from './model-availability.config';

export type BookCreatorUseCase =
  | 'generate-genre'
  | 'generate-character'
  | 'generate-setting'
  | 'generate-plot'
  | 'generate-narrative'
  | 'generate-audience'
  | 'generate-style'
  | 'generate-world-lore'
  | 'generate-series-ideas'
  | 'generate-series-plot'
  | 'generate-section'
  | 'generate-title';

export const BOOK_CREATOR_EXEC_CONFIG: Record<BookCreatorUseCase, UseCaseExecConfig> = {
  'generate-genre': { maxTokens: 16384 },
  'generate-character': { maxTokens: 16384 },
  'generate-setting': { maxTokens: 16384 },
  'generate-plot': { maxTokens: 16384 },
  'generate-narrative': { maxTokens: 16384 },
  'generate-audience': { maxTokens: 16384 },
  'generate-style': { maxTokens: 16384 },
  'generate-world-lore': { maxTokens: 16384, retries: 2 },
  'generate-series-ideas': { maxTokens: 16384 },
  'generate-series-plot': { maxTokens: 8192 },
  'generate-section': { maxTokens: 16384 },
  'generate-title': { maxTokens: 16384 },
};
