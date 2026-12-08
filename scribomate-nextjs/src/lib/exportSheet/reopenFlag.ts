/**
 * One-shot session-storage flag used to re-open the ExportStudio bottom
 * sheet after the user returned from a side-trip (e.g. clicked an
 * Adventure "Spielen"-Link, played, hit back). Without this flag the
 * Whiteboard's `useExportSheetAutoOpen` sees the same `bookId:ready`
 * trigger-key it already consumed on first mount and stays closed.
 *
 * Pattern: caller marks immediately BEFORE `router.push` to a route
 * that may navigate back. Hook consumes on mount and triggers the open.
 */

const KEY = (bookId: string) => `exportSheet:reopen:${bookId}`;

export function markSheetReopenOnReturn(bookId: string): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    sessionStorage.setItem(KEY(bookId), '1');
  } catch {
    // sessionStorage can be unavailable (private mode + quota limits) —
    // the user just doesn't get the auto-reopen, which is a minor UX
    // regression but not a functional failure.
  }
}

export function consumeSheetReopen(bookId: string | null): boolean {
  if (typeof window === 'undefined' || !bookId) return false;
  try {
    const v = sessionStorage.getItem(KEY(bookId));
    if (v) sessionStorage.removeItem(KEY(bookId));
    return v === '1';
  } catch {
    return false;
  }
}
