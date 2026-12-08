// src/lib/hooks/bookCreator/types.ts
/**
 * Shared types and utilities for BookCreator hooks
 * Centralizes type definitions to avoid duplication across hooks
 */

import type {
  BookType,
  BookCreatorStep,
  Genre,
  Setting,
  Audience,
  Plot,
  Narrative,
  Style,
  Character,
  Section,
} from '@/types/ScribomateBookData';
import type { BookContext, QuotaInfo } from '@/lib/services/bookCreator.service';
import type { CompressionViewPreferences } from '@/lib/utils/promptEnrichment';

// Re-export for convenience
export type { BookCreatorStep } from '@/types/ScribomateBookData';
export type { BookContext, QuotaInfo } from '@/lib/services/bookCreator.service';
export type { CompressionViewPreferences } from '@/lib/utils/promptEnrichment';

// ============================================================================
// Step Constants
// ============================================================================

/** All wizard steps in order */
export const STEP_ORDER: BookCreatorStep[] = [
  'bookType',
  'genre',
  'worldLore',   // WorldLore establishes world-level consistency before Setting
  'setting',
  'audience',
  'narrative',
  'style',
  'character',
  'plot',        // Moved after character to support character-driven narratives
  'section',
  'review',
];

/** Entity types that can be generated (excludes bookType and review) */
export type EntityType = 'genre' | 'worldLore' | 'setting' | 'audience' | 'plot' | 'narrative' | 'style' | 'character' | 'section';

/** Entity steps array for validation */
export const ENTITY_STEPS: EntityType[] = ['genre', 'worldLore', 'setting', 'audience', 'narrative', 'style', 'character', 'plot', 'section'];

/** Book type options */
export const BOOK_TYPES: BookType[] = ['childrens_book', 'young_adult', 'novel'];

// ============================================================================
// Entity Types
// ============================================================================

/** Union type of all entity items */
export type EntityItem = Genre | Setting | Audience | Plot | Narrative | Style | Character | Section;

/** Pinned items key type (plural form) */
export type PinnedItemsKey = 'genres' | 'settings' | 'audiences' | 'plots' | 'narratives' | 'styles' | 'characters' | 'sections';

/** Suggestions key type (plural form) */
export type SuggestionsKey = PinnedItemsKey;

// ============================================================================
// Map Types
// ============================================================================

/** Items (suggestions) map by step */
export interface ItemsMap {
  bookType: BookType[];
  genre: Genre[];
  worldLore: never[];  // WorldLore has separate handling, not via suggestions
  setting: Setting[];
  audience: Audience[];
  plot: Plot[];
  narrative: Narrative[];
  style: Style[];
  character: Character[];
  section: Section[];
  review: never[];
}

/** Selected items map by step */
export interface SelectedMap {
  bookType: BookType | null;
  genre: Genre | null;
  worldLore: null;             // WorldLore has separate handling
  setting: Setting | null;
  audience: Audience | null;
  plot: Plot | null;
  narrative: Narrative | null;
  style: Style | null;
  character: Character | null; // Always null (multi-select)
  section: Section | null;     // Always null (multi-select)
  review: null;
}

/** Loading state map by step */
export type LoadingMap = Record<BookCreatorStep, boolean>;

/** Initial empty loading state */
export const EMPTY_LOADING: LoadingMap = {
  bookType: false,
  genre: false,
  worldLore: false,
  setting: false,
  audience: false,
  plot: false,
  narrative: false,
  style: false,
  character: false,
  section: false,
  review: false,
};

// ============================================================================
// Entity ID Extractors
// ============================================================================

/**
 * Entity ID extractors by type
 * Used for pinning, deduplication, and comparison
 * All entities use _id (if available) or name as fallback
 */
export const getEntityId: Record<EntityType, (item: EntityItem) => string> = {
  genre: (item) => (item as Genre)._id || (item as Genre).name,
  worldLore: (item) => (item as unknown as Record<string, unknown>).premise as string || 'world-lore',
  setting: (item) => (item as Setting)._id || (item as Setting).name,
  audience: (item) => (item as Audience)._id || (item as Audience).name,
  plot: (item) => (item as Plot)._id || (item as Plot).name,
  narrative: (item) => (item as Narrative)._id || (item as Narrative).name,
  style: (item) => (item as Style)._id || (item as Style).name,
  character: (item) => (item as Character)._id || (item as Character).name,
  section: (item) => (item as Section)._id || (item as Section).name,
};

/**
 * Typed entity ID extractors for use in hooks that work with specific types
 */
export const getTypedEntityId = {
  genre: (item: Genre) => item._id || item.name,
  setting: (item: Setting) => item._id || item.name,
  audience: (item: Audience) => item._id || item.name,
  plot: (item: Plot) => item._id || item.name,
  narrative: (item: Narrative) => item._id || item.name,
  style: (item: Style) => item._id || item.name,
  character: (item: Character) => item._id || item.name,
  section: (item: Section) => item._id || item.name,
};

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Deduplicates a list of items by ID while preserving order
 * First occurrence wins; later duplicates are removed
 */
export function dedupeById<T extends EntityItem>(
  items: T[],
  getId: (item: T) => string
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const id = getId(item);
    if (id && !seen.has(id)) {
      seen.add(id);
      result.push(item);
    }
  }
  return result;
}

/**
 * Maps entity type to suggestions key (plural form)
 */
export function entityTypeToSuggestionsKey(entityType: EntityType): SuggestionsKey {
  return `${entityType}s` as SuggestionsKey;
}

/**
 * Maps entity type to pinned items key (same as suggestions key)
 */
export function entityTypeToPinnedKey(entityType: EntityType): PinnedItemsKey {
  return entityTypeToSuggestionsKey(entityType);
}

// ============================================================================
// Hook Return Types
// ============================================================================

/** Return type for useBookCreatorWizard */
export interface UseBookCreatorWizardReturn {
  // Navigation state
  currentStep: BookCreatorStep;
  currentStepIndex: number;
  isFirstStep: boolean;
  isLastStep: boolean;

  // Navigation actions
  setCurrentStep: (step: BookCreatorStep) => void;
  goToNextStep: () => void;
  goToPreviousStep: () => void;

  // Loading/Error state (shared with operations via config)
  isLoading: LoadingMap;
  setIsLoading: React.Dispatch<React.SetStateAction<LoadingMap>>;
  isAnyLoading: boolean;
  error: Error | null;
  setError: React.Dispatch<React.SetStateAction<Error | null>>;
}

/** Return type for useBookCreatorData */
export interface UseBookCreatorDataReturn {
  // Items (suggestions)
  items: ItemsMap;
  getItemsForStep: (step: BookCreatorStep) => EntityItem[];

  // Selection (single-select)
  selected: SelectedMap;
  selectItem: <T extends EntityItem | BookType>(step: BookCreatorStep, item: T | null) => void;
  getSelectedForStep: (step: BookCreatorStep) => EntityItem | BookType | null;

  // Multi-select (characters & sections)
  addedCharacters: Character[];
  addedSections: Section[];
  addCharacter: (character: Character) => Promise<void>;
  removeCharacter: (character: Character) => Promise<void>;
  isCharacterAdded: (character: Character) => boolean;
  addSection: (section: Section) => Promise<void>;
  removeSection: (section: Section) => Promise<void>;
  isSectionAdded: (section: Section) => boolean;
  addAllCharacters: (characters: Character[]) => Promise<void>;
  addAllSections: (sections: Section[]) => Promise<void>;

  // Context
  bookContext: BookContext;
  compressionViewPreferences: CompressionViewPreferences;

  // Storage status
  isStorageLoading: boolean;

  // Reset
  reset: () => void;
}

/** Configuration for useBookCreatorOperations (Config-Pattern) */
export interface UseBookCreatorOperationsConfig {
  /** Setter for loading state (from Wizard hook) */
  setIsLoading: React.Dispatch<React.SetStateAction<LoadingMap>>;
  /** Setter for error state (from Wizard hook) */
  setError: React.Dispatch<React.SetStateAction<Error | null>>;
}

/** WorldLore generation result */
export interface WorldLoreGenerationResult {
  worldLore: import('@/types/world-lore.types').WorldLore | null;
  quotaInfo?: QuotaInfo;
}

/** Return type for useBookCreatorOperations */
export interface UseBookCreatorOperationsReturn {
  /** Generate entities for a specific step */
  generateForStep: (step: EntityType, prompt: string, model?: string) => Promise<void>;
  /** Generate WorldLore (separate method - returns result directly instead of storing in suggestions) */
  generateWorldLore: (prompt: string, model?: string) => Promise<WorldLoreGenerationResult>;
}

/** Combined return type for useBookCreator facade */
export interface UseBookCreatorReturn {
  // Navigation (from Wizard)
  currentStep: BookCreatorStep;
  setCurrentStep: (step: BookCreatorStep) => void;
  goToNextStep: () => void;
  goToPreviousStep: () => void;
  isFirstStep: boolean;
  isLastStep: boolean;

  // Items (from Data)
  items: ItemsMap;
  getItemsForStep: (step: BookCreatorStep) => EntityItem[];

  // Selection (from Data)
  selected: SelectedMap;
  selectItem: <T extends EntityItem | BookType>(step: BookCreatorStep, item: T | null) => void;
  getSelectedForStep: (step: BookCreatorStep) => EntityItem | BookType | null;

  // Multi-select (from Data)
  addedCharacters: Character[];
  addedSections: Section[];
  addCharacter: (character: Character) => void;
  removeCharacter: (character: Character) => void;
  addSection: (section: Section) => void;
  removeSection: (section: Section) => void;
  isCharacterAdded: (character: Character) => boolean;
  isSectionAdded: (section: Section) => boolean;
  addAllCharacters: (characters: Character[]) => Promise<void>;
  addAllSections: (sections: Section[]) => Promise<void>;

  // Generation (from Operations)
  generateForStep: (step: EntityType, prompt: string, model?: string) => Promise<void>;
  generateWorldLore: (prompt: string, model?: string) => Promise<WorldLoreGenerationResult>;
  isLoading: LoadingMap;
  isAnyLoading: boolean;
  error: Error | null;

  // Context (from Data)
  bookContext: BookContext;

  // Storage status (from Data)
  isStorageLoading: boolean;

  // Reset (from Data)
  reset: () => void;
}
