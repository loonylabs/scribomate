// src/lib/hooks/bookCreator/useBookCreator.ts
/**
 * Main BookCreator facade hook
 * Composes specialized hooks for a unified API
 *
 * Architecture:
 * - useBookCreatorWizard: UI state (navigation, loading, error)
 * - useBookCreatorData: Data extraction (items, selection, multi-select, context)
 * - useBookCreatorOperations: API calls (generation)
 *
 * This facade maintains backward compatibility with the original API
 * while delegating to focused, testable hooks internally.
 *
 * @since Hook Composition Refactoring
 */

import { useBookCreatorWizard } from './useBookCreatorWizard';
import { useBookCreatorData } from './useBookCreatorData';
import { useBookCreatorOperations } from './useBookCreatorOperations';
import type { UseBookCreatorReturn } from './types';

// Re-export types for convenience
export type { BookCreatorStep, UseBookCreatorReturn } from './types';
export { STEP_ORDER, ENTITY_STEPS, BOOK_TYPES } from './types';

/**
 * Main BookCreator hook (Facade)
 *
 * Composes three specialized hooks:
 * 1. useBookCreatorWizard - UI state (navigation, loading, error)
 * 2. useBookCreatorData - Data (items, selection, multi-select, context)
 * 3. useBookCreatorOperations - API calls (generation)
 *
 * Usage:
 * ```typescript
 * const {
 *   currentStep,
 *   goToNextStep,
 *   items,
 *   selectItem,
 *   generateForStep,
 *   isLoading,
 * } = useBookCreator();
 * ```
 *
 * For advanced usage, import the specialized hooks directly:
 * ```typescript
 * import { useBookCreatorWizard } from '@/lib/hooks/bookCreator/useBookCreatorWizard';
 * import { useBookCreatorData } from '@/lib/hooks/bookCreator/useBookCreatorData';
 * import { useBookCreatorOperations } from '@/lib/hooks/bookCreator/useBookCreatorOperations';
 * ```
 */
export function useBookCreator(): UseBookCreatorReturn {
  // ============================================================================
  // Compose Specialized Hooks
  // ============================================================================

  // 1. Wizard hook: UI state (navigation, loading, error)
  const wizard = useBookCreatorWizard();

  // 2. Data hook: Items, selection, multi-select, context
  const data = useBookCreatorData();

  // 3. Operations hook: Generation (receives state setters via config pattern)
  const operations = useBookCreatorOperations(
    {
      setIsLoading: wizard.setIsLoading,
      setError: wizard.setError,
    },
    {
      bookContext: data.bookContext,
      compressionViewPreferences: data.compressionViewPreferences,
      addedCharacters: data.addedCharacters,
      addedSections: data.addedSections,
    }
  );

  // ============================================================================
  // Return Unified API (maintains backward compatibility)
  // ============================================================================

  return {
    // Navigation (from Wizard)
    currentStep: wizard.currentStep,
    setCurrentStep: wizard.setCurrentStep,
    goToNextStep: wizard.goToNextStep,
    goToPreviousStep: wizard.goToPreviousStep,
    isFirstStep: wizard.isFirstStep,
    isLastStep: wizard.isLastStep,

    // Items (from Data)
    items: data.items,
    getItemsForStep: data.getItemsForStep,

    // Selection (from Data)
    selected: data.selected,
    selectItem: data.selectItem,
    getSelectedForStep: data.getSelectedForStep,

    // Multi-select (from Data)
    addedCharacters: data.addedCharacters,
    addedSections: data.addedSections,
    addCharacter: data.addCharacter,
    removeCharacter: data.removeCharacter,
    addSection: data.addSection,
    removeSection: data.removeSection,
    isCharacterAdded: data.isCharacterAdded,
    isSectionAdded: data.isSectionAdded,
    addAllCharacters: data.addAllCharacters,
    addAllSections: data.addAllSections,

    // Generation (from Operations)
    generateForStep: operations.generateForStep,
    generateWorldLore: operations.generateWorldLore,

    // Loading/Error state (from Wizard)
    isLoading: wizard.isLoading,
    isAnyLoading: wizard.isAnyLoading,
    error: wizard.error,

    // Context (from Data)
    bookContext: data.bookContext,

    // Storage status (from Data)
    isStorageLoading: data.isStorageLoading,

    // Reset (from Data + Wizard state reset)
    reset: () => {
      // Reset data (storage state)
      data.reset();
      // Wizard state is automatically reset via storage sync in useBookCreatorWizard
    },
  };
}

export default useBookCreator;
