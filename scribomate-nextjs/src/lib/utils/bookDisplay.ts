/**
 * Book Display Utilities
 *
 * Centralized badge styling and display logic for books.
 * Used by PlotCard, BookManagementDialog, RecentBookCard, etc.
 *
 * @since Plot Management Refactoring (Feb 2026)
 */

import type { BookSummary } from '@/lib/services/bookSync.service';

// =============================================================================
// Badge Style Types
// =============================================================================

export interface BadgeStyle {
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export interface CreationModeBadge extends BadgeStyle {
  label: 'Whiteboard' | 'Book Creator' | 'Mira Cards';
}

export interface WhiteboardStatusBadge extends BadgeStyle {
  isComplete: boolean;
  /** i18n key for the status label */
  labelKey: string;
  /** Fallback label when t() is not available */
  fallbackLabel: string;
}

// =============================================================================
// Predicates
// =============================================================================

/**
 * Checks if a book was created via Whiteboard workflow.
 * Catches both 'whiteboard' and 'whiteboard-story' creation modes.
 */
export function isWhiteboardBook(book: BookSummary | null | undefined): boolean {
  return book?.creation_mode?.includes('whiteboard') ?? false;
}

/**
 * Checks if a book was created via Mira Cards (covers historical Story-Spark
 * rows: the 2026-05-26 migration normalised 'spark' / 'story-spark' / 'mira-cards'
 * markers to the canonical 'mira').
 */
export function isMiraCardsBook(book: BookSummary | null | undefined): boolean {
  return book?.creation_mode === 'mira';
}

// =============================================================================
// Badge Getters
// =============================================================================

/**
 * Returns creation mode badge styling and label.
 * Returns null if creation_mode is not set.
 */
export function getCreationModeBadge(book: BookSummary | null | undefined): CreationModeBadge | null {
  if (!book?.creation_mode) return null;

  if (book.creation_mode === 'mira') {
    return {
      label: 'Mira Cards',
      bgClass: 'bg-pink-500/15',
      textClass: 'text-pink-600 dark:text-pink-400',
      borderClass: 'border-pink-500/25',
    };
  }

  if (book.creation_mode.includes('whiteboard')) {
    return {
      label: 'Whiteboard',
      bgClass: 'bg-emerald-500/15',
      textClass: 'text-emerald-600 dark:text-emerald-400',
      borderClass: 'border-emerald-500/25',
    };
  }

  return {
    label: 'Book Creator',
    bgClass: 'bg-purple-500/15',
    textClass: 'text-purple-600 dark:text-purple-400',
    borderClass: 'border-purple-500/25',
  };
}

/**
 * Returns whiteboard status badge styling.
 * Returns null if the book has no entry_strategy (i.e. no whiteboard session).
 */
export function getWhiteboardStatusBadge(book: BookSummary | null | undefined): WhiteboardStatusBadge | null {
  if (!book?.entry_strategy) return null;

  if (book.whiteboard_complete) {
    return {
      isComplete: true,
      labelKey: 'bookManagement.whiteboardComplete',
      fallbackLabel: 'WB Complete',
      bgClass: 'bg-green-500/15',
      textClass: 'text-green-600 dark:text-green-400',
      borderClass: 'border-green-500/25',
    };
  }

  return {
    isComplete: false,
    labelKey: 'bookManagement.whiteboardInProgress',
    fallbackLabel: 'WB In Progress',
    bgClass: 'bg-orange-500/15',
    textClass: 'text-orange-600 dark:text-orange-400',
    borderClass: 'border-orange-500/25',
  };
}
