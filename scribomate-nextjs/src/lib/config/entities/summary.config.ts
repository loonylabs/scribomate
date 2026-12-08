// src/lib/config/entities/summary.config.ts
/**
 * Central Summary Configuration for BookCreator panels
 * Panel order, key mappings, and multi-step definitions
 */

import type { BookCreatorStep } from '@/types/ScribomateBookData';

/* ========== Panel Order ========== */

/**
 * Order of panels in the BookSummary view
 * Now includes bookType at the beginning and style after narrative
 * WorldLore comes after Genre to establish world rules before Setting
 * Plot is positioned after character to support character-driven narratives
 */
export const PANEL_ORDER: BookCreatorStep[] = [
  'bookType',
  'genre',
  'worldLore',   // WorldLore establishes world-level consistency before Setting
  'setting',
  'audience',
  'narrative',
  'style',
  'character',
  'plot',        // Moved after character
  'section'
] as const;

/**
 * Full panel order including bookType (for wizard flow)
 * Same as PANEL_ORDER for consistency
 */
export const FULL_PANEL_ORDER: BookCreatorStep[] = PANEL_ORDER;

/* ========== Key Mappings ========== */

/**
 * Maps step names to their corresponding keys in ScribomateBookData.book
 * Used to access the correct data field for each entity type
 * Note: worldLore is stored in cnt_worlds.world_data, not in book
 */
export const singularKeyMap: Record<BookCreatorStep, string> = {
  bookType: 'bookType',
  genre: 'genre',
  worldLore: 'worldLore',   // Stored in cnt_worlds.world_data
  setting: 'setting',
  audience: 'audience',
  plot: 'plot',
  narrative: 'narrative',
  style: 'style',
  character: 'characters',  // Note: plural for array
  section: 'sections',      // Note: plural for array
  review: 'characters'      // Fallback
};

/* ========== Multi-Select Steps ========== */

/**
 * Steps that allow multiple items (arrays)
 */
export const MULTI_STEPS: BookCreatorStep[] = ['character', 'section'];

/**
 * Check if a step allows multiple items
 */
export const isMultiStep = (step: BookCreatorStep): boolean => {
  return MULTI_STEPS.includes(step);
};

/* ========== Tab Configuration ========== */

export const BOOK_SUMMARY_TABS = {
  visualization: {
    icon: 'wand-2',
    labelKey: 'bookSummary.tabs.wizard',
    defaultLabel: 'Wizard'
  },
  json: {
    icon: 'code',
    labelKey: 'bookSummary.tabs.json',
    defaultLabel: 'JSON'
  },
  bookManagement: {
    icon: 'library',
    labelKey: 'bookSummary.tabs.bookManagement',
    defaultLabel: 'Book Management'
  }
} as const;

export type BookSummaryTab = keyof typeof BOOK_SUMMARY_TABS;
