/**
 * Book Metadata Extraction Utilities
 *
 * Centralized helper functions for extracting metadata from book_data JSONB.
 * Used across API routes, services, and components to ensure consistent extraction.
 *
 * @see BookSummary in bookSync.service.ts for the canonical metadata interface
 */

/**
 * Extracted book metadata from book_data JSONB
 */
export interface BookMetadata {
  /** Book language (de/en) - stored in book_data.book.language */
  language: 'de' | 'en' | null;
  /** Book type (childrens_book, young_adult, novel) */
  bookType: 'childrens_book' | 'young_adult' | 'novel' | null;
  /** Creation mode indicating which feature created the book */
  creationMode: 'mira' | 'whiteboard' | 'whiteboard-story' | 'book-creator' | 'agent' | null;
  /** Reference to the book's world in cnt_worlds table */
  worldId: string | null;
}

/**
 * Raw book_data structure from database
 * Minimal type for the extraction function
 */
interface BookDataInput {
  book?: {
    language?: string;
    bookType?: string;
    creationMode?: string;
    worldId?: string;
  };
}

/**
 * Extract metadata from book_data JSONB field
 *
 * Handles:
 * - Missing or null values for language
 * - Missing or null values
 * - Type coercion to expected types
 *
 * @param bookData - The book_data JSONB field from cnt_books table
 * @returns Extracted metadata with null for missing values
 *
 * @example
 * ```typescript
 * const { data: book } = await supabase.from('cnt_books').select('book_data').single();
 * const metadata = extractBookMetadata(book.book_data);
 * console.log(metadata.language); // 'de' | 'en' | null
 * ```
 */
export function extractBookMetadata(bookData: unknown): BookMetadata {
  const data = bookData as BookDataInput | null | undefined;
  const bookSection = data?.book;

  const rawLanguage = bookSection?.language;
  const language = isValidLanguage(rawLanguage) ? rawLanguage : null;

  // Book type
  const rawBookType = bookSection?.bookType;
  const bookType = isValidBookType(rawBookType) ? rawBookType : null;

  // Creation mode: explicit field on the book block.
  const rawCreationMode = bookSection?.creationMode;
  const creationMode: BookMetadata['creationMode'] = isValidCreationMode(rawCreationMode)
    ? rawCreationMode
    : null;

  // World ID
  const worldId = bookSection?.worldId || null;

  return {
    language,
    bookType,
    creationMode,
    worldId,
  };
}

/**
 * Type guard for valid language values
 */
function isValidLanguage(value: unknown): value is 'de' | 'en' {
  return value === 'de' || value === 'en';
}

/**
 * Type guard for valid book type values
 */
function isValidBookType(
  value: unknown
): value is 'childrens_book' | 'young_adult' | 'novel' {
  return (
    value === 'childrens_book' ||
    value === 'young_adult' ||
    value === 'novel'
  );
}

/**
 * Type guard for valid creation mode values
 */
function isValidCreationMode(
  value: unknown
): value is 'mira' | 'whiteboard' | 'whiteboard-story' | 'book-creator' | 'agent' {
  return value === 'mira' || value === 'whiteboard' || value === 'whiteboard-story' || value === 'book-creator' || value === 'agent';
}

/**
 * Check if a book was created via Mira Cards (covers historical Story-Spark
 * rows: the 2026-05-26 migration normalised 'spark' / 'story-spark' / 'mira-cards'
 * markers to the canonical 'mira').
 */
export function isMiraCardsBook(bookData: unknown): boolean {
  const metadata = extractBookMetadata(bookData);
  return metadata.creationMode === 'mira';
}

/**
 * Get the continue URL for a book based on its creation mode
 *
 * ⚠️ Currently referenced only by its own test — no production caller. Before
 * wiring it up, note that `/book-creator` is an admin-only surface (see
 * ADMIN_ONLY_PAGES in `src/proxy.ts`): a non-admin sent here is redirected to
 * the dashboard. Prefer `getBookNavigationPath`, or branch on the role.
 *
 * @param bookId - The book's UUID
 * @param bookData - The book_data JSONB field or extracted metadata
 * @returns The URL to continue editing the book
 */
export function getBookContinueUrl(bookId: string, bookData: unknown): string {
  const isMira = isMiraCardsBook(bookData);
  return isMira ? `/mira-cards?bookId=${bookId}` : `/book-creator?bookId=${bookId}`;
}
