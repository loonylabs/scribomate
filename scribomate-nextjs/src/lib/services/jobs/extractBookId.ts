/**
 * Defensive bookId extraction for the LLM-Job + Pipeline-Job orchestrators.
 *
 * History (post-R42 fallout, 2026-05-09):
 *   The R42 refactor made the orchestrators read `bookId` straight off the
 *   request input. But two flavors of caller exist in the wild:
 *     1. Top-level `bookId` (the canonical post-R42 contract).
 *     2. Nested `scribomateBookData.bookId` (legacy whiteboard pattern that
 *        survived the migration in several routes + their frontend callers).
 *
 *   Reading only top-level silently lost `bookId` for nested-flavor callers,
 *   which propagated null into `sys_jobs_llm.book_id` and onward into
 *   `bill_usage_logs.book_id` — breaking Cost Analysis per book for ~11 days.
 *
 * Resolution: this helper is the single chokepoint. Both orchestrators route
 * through it. Frontend cleanup eliminates the nested flavor over time, but
 * the fallback stays as defense-in-depth.
 *
 * Pipeline children also chain to a `parentBookId` (the pipeline row's
 * `book_id`) so child input schemas without a `bookId` field still inherit
 * the parent's book context.
 */

interface BookIdShape {
  bookId?: string | null;
  scribomateBookData?: {
    bookId?: string | null;
  };
}

export function extractBookId(input: unknown, fallback: string | null = null): string | null {
  const i = input as BookIdShape | null | undefined;
  return i?.bookId ?? i?.scribomateBookData?.bookId ?? fallback;
}
