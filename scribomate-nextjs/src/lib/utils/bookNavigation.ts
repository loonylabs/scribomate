/**
 * Book Navigation Helper
 *
 * Centralized routing logic for book selection across the app.
 * Determines the correct navigation target based on book state:
 * - Mira Cards books → /books/[id]/read (Mira's reader is the generic reader)
 * - Whiteboard in progress → /whiteboard
 * - Book Creator → /book-creator or /mode-type-selection
 *
 * @since Whiteboard Navigation Fix (Jan 2026)
 */

import type { BookSummary } from '@/lib/services/bookSync.service';

/**
 * Navigation target for a book
 */
export interface BookNavigationTarget {
  /** The path to navigate to */
  path: string;
  /** Reason for this navigation target (for debugging/logging) */
  reason: 'mira' | 'whiteboard-in-progress' | 'book-creator' | 'mode-selection';
}

/**
 * Determines the navigation target for a book based on its state.
 *
 * Priority order:
 * 1. Mira Cards mode → /books/[id]/read
 * 2. Whiteboard in progress (has entry_strategy but not complete) → /whiteboard
 * 3. Book Creator with progress → /book-creator
 * 4. No progress → /mode-type-selection
 *
 * @param book - The book summary with state information
 * @param options - Optional configuration
 * @param options.hasBookCreatorProgress - Whether book has progress in Book Creator (bookType set + step beyond bookType)
 * @returns Navigation target with path and reason
 */
export function getBookNavigationTarget(
  book: BookSummary | undefined | null,
  options?: {
    hasBookCreatorProgress?: boolean;
  }
): BookNavigationTarget {
  const bookId = book?.id;

  // Mira Cards book (migration 20260526210000 normalised 'spark' /
  // 'story-spark' / 'mira-cards' to 'mira'). Routes to the generic reader; if
  // the pipeline is still running, the Reader shows an "in progress" empty-state
  // instead of crashing.
  if (book?.creation_mode === 'mira') {
    return {
      path: bookId ? `/books/${bookId}/read` : '/dashboard',
      reason: 'mira',
    };
  }

  // Whiteboard in progress - has entry strategy but not complete
  const hasWhiteboardInProgress = book?.entry_strategy && !book?.whiteboard_complete;
  if (hasWhiteboardInProgress) {
    return {
      path: `/whiteboard${bookId ? `?bookId=${bookId}` : ''}`,
      reason: 'whiteboard-in-progress',
    };
  }

  // Book Creator with progress.
  //
  // ⚠️ Dead branch today: no caller passes `hasBookCreatorProgress`, so this
  // never fires and every book without a whiteboard falls through to
  // /mode-type-selection. Keep it that way unless you also branch on the role
  // — `/book-creator` is admin-only (ADMIN_ONLY_PAGES in `src/proxy.ts`) and a
  // non-admin routed here lands on the dashboard instead of their book.
  if (options?.hasBookCreatorProgress) {
    return {
      path: `/book-creator${bookId ? `?bookId=${bookId}` : ''}`,
      reason: 'book-creator',
    };
  }

  return {
    path: `/mode-type-selection${bookId ? `?bookId=${bookId}` : ''}`,
    reason: 'mode-selection',
  };
}

/**
 * Simple version that returns just the path string.
 * Use this when you don't need the reason for debugging.
 */
export function getBookNavigationPath(
  book: BookSummary | undefined | null,
  options?: {
    hasBookCreatorProgress?: boolean;
  }
): string {
  return getBookNavigationTarget(book, options).path;
}
