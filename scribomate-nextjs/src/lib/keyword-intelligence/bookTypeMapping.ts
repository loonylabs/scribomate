/**
 * Maps `BookType` (from the Book Creator catalogue) to the
 * `ContentTypeLens` used by the Keyword Intelligence Engine.
 *
 * The mapping is a pragmatic heuristic, not a hard rule:
 *   - Children's books and Young Adult are most often published as
 *     illustrated videos on YouTube → `video` lens.
 *   - Adult novels are typically published as ebooks or audiobooks
 *     → default to `book`; the user can override via the UI toggle
 *     for audio-first releases.
 *
 * Users can always override the lens manually — this mapping only
 * seeds the initial toggle value in PlotFormDialog.
 */

import { BookType } from '@/shared/config/book-types.config';
import type { SeoContentType } from '@/types/ScribomateBookData';

const BOOK_TYPE_TO_CONTENT_TYPE: Record<BookType, SeoContentType> = {
  [BookType.ChildrensBook]: 'video',
  [BookType.YoungAdult]: 'video',
  [BookType.Novel]: 'book',
};

export function mapBookTypeToContentType(
  bookType: BookType | null | undefined
): SeoContentType {
  if (!bookType) return 'video';
  return BOOK_TYPE_TO_CONTENT_TYPE[bookType] ?? 'video';
}
