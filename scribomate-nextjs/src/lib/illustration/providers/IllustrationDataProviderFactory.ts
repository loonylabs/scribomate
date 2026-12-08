/**
 * IllustrationDataProviderFactory
 *
 * Factory for creating mode-specific IllustrationDataProvider instances.
 * Determines the correct provider based on book data structure.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import type { Locale } from '@/lib/ai/schemas/types';
import type { BookCreationMode } from '@/components/shared/ExportStudio/types';
import { WhiteboardDataProvider } from './WhiteboardDataProvider';
import { BookCreatorDataProvider } from './BookCreatorDataProvider';
import type { IllustrationDataProvider, ProviderBookData } from './types';

/**
 * Detect book creation mode from book data.
 * Uses explicit creationMode first, then infers from data structure.
 *
 * @throws Error if mode cannot be determined
 */
export function detectBookCreationMode(bookData: ProviderBookData): BookCreationMode {
  // 1. Explicit creationMode (preferred).
  const explicitMode = bookData.book?.creationMode;
  if (explicitMode) {
    return explicitMode;
  }

  // 2. Infer from data structure. Whiteboard + Mira Cards both use
  //    whiteboardStoryConfig; the `concept` top-level field covers older
  //    book_data shapes that never got migrated to the nested form.
  if (bookData.book?.whiteboardStoryConfig?.concept || bookData.concept) {
    return 'whiteboard-story';
  }

  // Book Creator: has genre or plot metadata
  if (bookData.book?.genre || bookData.book?.plot) {
    return 'book-creator';
  }

  // Cannot determine mode - fail fast
  throw new Error(
    'IllustrationDataProviderFactory: Cannot determine book creation mode. ' +
      'Book data has no concept, whiteboardStoryConfig, or genre/plot metadata.'
  );
}

/**
 * Create the appropriate provider based on book data.
 *
 * @param bookId - The book ID
 * @param bookData - Book data containing mode-specific information
 * @param bookLanguage - Book language for LLM operations
 * @returns IllustrationDataProvider instance
 * @throws Error if provider cannot be created
 */
export function createIllustrationDataProvider(
  bookId: string,
  bookData: ProviderBookData,
  bookLanguage: Locale
): IllustrationDataProvider {
  const mode = detectBookCreationMode(bookData);

  const params = { bookId, bookData, bookLanguage };

  switch (mode) {
    case 'mira':
    case 'whiteboard-story':
      // Mira Cards books share the Whiteboard pipeline + data shape; only the
      // UI surface differs. One provider serves both.
      return new WhiteboardDataProvider(params);

    case 'book-creator':
      return new BookCreatorDataProvider(params);

    default:
      throw new Error(`IllustrationDataProviderFactory: Unknown mode "${mode}"`);
  }
}

/**
 * Type guard to check if book data is valid for illustration.
 */
export function canCreateProvider(bookData: ProviderBookData | null | undefined): boolean {
  if (!bookData) return false;

  try {
    detectBookCreationMode(bookData);
    return true;
  } catch {
    return false;
  }
}
