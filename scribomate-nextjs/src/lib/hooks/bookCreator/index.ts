// src/lib/hooks/bookCreator/index.ts
/**
 * BookCreator hooks barrel export
 *
 * Architecture:
 * - useBookCreator: Main facade (recommended for most use cases)
 * - useBookCreatorWizard: UI state (navigation, loading, error)
 * - useBookCreatorData: Data extraction (items, selection, multi-select)
 * - useBookCreatorOperations: API calls (generation)
 * - useBookPinning: Pinning functionality
 * - useOverrideConsumption: Whiteboard override tracking
 */

// Primary facade (recommended)
export { useBookCreator, default } from './useBookCreator';
export type { UseBookCreatorReturn } from './types';

// Specialized hooks (for advanced usage)
export { useBookCreatorWizard } from './useBookCreatorWizard';
export { useBookCreatorData } from './useBookCreatorData';
export { useBookCreatorOperations } from './useBookCreatorOperations';
export type {
  UseBookCreatorWizardReturn,
  UseBookCreatorDataReturn,
  UseBookCreatorOperationsConfig,
  UseBookCreatorOperationsReturn,
} from './types';

// Existing hooks
export { useBookPinning } from './useBookPinning';
export type { UseBookPinningReturn } from './useBookPinning';
export { useOverrideConsumption } from './useOverrideConsumption';
export type { UseOverrideConsumptionResult } from './useOverrideConsumption';

// Types and utilities
export type {
  BookCreatorStep,
  EntityType,
  EntityItem,
  ItemsMap,
  SelectedMap,
  LoadingMap,
  BookContext,
  CompressionViewPreferences,
  PinnedItemsKey,
  SuggestionsKey,
} from './types';

export {
  STEP_ORDER,
  ENTITY_STEPS,
  BOOK_TYPES,
  EMPTY_LOADING,
  getEntityId,
  getTypedEntityId,
  dedupeById,
  entityTypeToSuggestionsKey,
  entityTypeToPinnedKey,
} from './types';
