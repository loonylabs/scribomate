/**
 * loadJobThumbnail
 *
 * Reads the just-persisted `ThumbnailData` out of `book_data.book.thumbnails[]`
 * via `GET /api/books/[bookId]`. Used by `useExportThumbnail` and
 * `useExportThumbnailCompose` after their polling sees `COMPLETED` — the worker
 * has written `book_data` BEFORE marking the job complete (verified in
 * `app/api/exports/thumbnail/{initiate,compose}/route.ts`), so DB is the
 * authoritative source. Job-metadata is missing fields like `titleSuggestions`
 * that the worker writes to DB but never reflects back into the metadata blob.
 *
 * Match-Strategie (race-frei, defensive):
 *   1. `storageRef.fileId` / `imageUrl` matches `match.fileId` (preferred — only
 *      truly 1:1 identifier between job-row and thumbnail-entry).
 *   2. `thumbnails[activeThumbnailIndex]` if its `generatedAt >= floor`.
 *   3. `thumbnails[length-1]` if its `generatedAt >= floor`.
 *   4. `null` — caller decides fallback (typically: rebuild from job.metadata).
 *
 * Never throws. All failure modes (network, 4xx/5xx, missing book_data, no
 * match) collapse to `null` so the hook can pick a fallback without try/catch.
 */
import { logger } from '@/lib/logging';
import type { ThumbnailData } from '@/types/series.types';

import { apiFetch } from '@/lib/api/apiFetch';
export interface LoadThumbnailMatch {
  /** `job.mediaRef.fileId` — preferred, race-safe. */
  fileId?: string;
  /**
   * ISO timestamp; reject thumbnails older than this. Defensive lower bound
   * that prevents a stale entry from being returned when the primary match
   * fails. Typically set to `job.startedAt` or `job.createdAt`.
   */
  generatedAtFloor?: string;
}

interface BookResponse {
  data?: { book?: { book_data?: unknown } };
  book?: { book_data?: unknown };
}

interface BookDataShape {
  book?: {
    thumbnails?: ThumbnailData[];
    activeThumbnailIndex?: number;
  };
}

export async function loadJobThumbnail(
  bookId: string,
  match: LoadThumbnailMatch,
): Promise<ThumbnailData | null> {
  if (!bookId) return null;

  let response: Response;
  try {
    response = await apiFetch(`/api/books/${bookId}`);
  } catch (error) {
    logger.warn('[loadJobThumbnail] network failure', {
      context: 'loadJobThumbnail',
      metadata: { bookId, error: error instanceof Error ? error.message : String(error) },
    });
    return null;
  }

  if (!response.ok) {
    logger.warn('[loadJobThumbnail] non-ok response', {
      context: 'loadJobThumbnail',
      metadata: { bookId, status: response.status },
    });
    return null;
  }

  let json: BookResponse;
  try {
    json = (await response.json()) as BookResponse;
  } catch (error) {
    logger.warn('[loadJobThumbnail] response not JSON', {
      context: 'loadJobThumbnail',
      metadata: { bookId, error: error instanceof Error ? error.message : String(error) },
    });
    return null;
  }

  // The book GET endpoint wraps responses as `{ success, data: { book } }`
  // (see `successResponse` in `lib/api/responses.ts`). Tolerate the older
  // un-wrapped shape too — VideoDetail already does at line 847.
  const book = json.data?.book ?? json.book;
  const bookData = book?.book_data as BookDataShape | null | undefined;
  const thumbnails = bookData?.book?.thumbnails;

  if (!thumbnails || thumbnails.length === 0) {
    return null;
  }

  // 1. fileId-Match — primary, race-safe.
  if (match.fileId) {
    const byFileId = thumbnails.find((t) => {
      const ref = t.storageRef;
      // StorageReference is a discriminated union: only the GDrive variant
      // has `fileId`. Supabase refs use bucket+path and never match here.
      if (ref && ref.provider === 'google_drive' && ref.fileId === match.fileId) return true;
      return t.imageUrl === match.fileId;
    });
    if (byFileId && passesFloor(byFileId, match.generatedAtFloor)) {
      return byFileId;
    }
  }

  // 2. activeThumbnailIndex — fallback.
  const activeIdx = bookData?.book?.activeThumbnailIndex;
  if (typeof activeIdx === 'number' && activeIdx >= 0 && activeIdx < thumbnails.length) {
    const byIndex = thumbnails[activeIdx];
    if (passesFloor(byIndex, match.generatedAtFloor)) {
      return byIndex;
    }
  }

  // 3. last entry — last-resort fallback.
  const last = thumbnails[thumbnails.length - 1];
  if (passesFloor(last, match.generatedAtFloor)) {
    return last;
  }

  // No candidate satisfies the floor — caller will rebuild from job.metadata.
  return null;
}

/**
 * Returns true when the thumbnail was generated at or after `floor`. When no
 * floor is supplied, every candidate passes (we trust the match.fileId path).
 */
function passesFloor(thumbnail: ThumbnailData, floor: string | undefined): boolean {
  if (!floor) return true;
  if (!thumbnail.generatedAt) return true; // legacy entries without timestamp
  return thumbnail.generatedAt >= floor;
}
