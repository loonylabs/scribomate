/**
 * Admin CMS — List 16:9 thumbnails of a book for the Channel Cover Picker.
 *
 * GET /api/admin/cms/books/[bookId]/thumbnails
 *
 * Reads `cnt_books.book_data.book.thumbnails[]`, filters to 16:9 entries and
 * returns a list with stable IDs + a best-effort `isAccessible` hint. The hint
 * is a shape check only — the authoritative check happens when the admin
 * clicks an item and the copy route tries to download the bytes.
 *
 * @since Story ch02 channel-cover-picker
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import {
  buildThumbnailId,
  isThumbnailAccessibleShape,
  type ThumbnailEntry,
} from '@/lib/cms/thumbnail-picker.utils';

const CONTEXT = 'api/admin/cms/books/[bookId]/thumbnails';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ bookId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: false });
  if (adminError) return adminError;

  try {
    const { bookId } = await context.params;

    const adminClient = getAdminClient();
    const { data: book, error } = await adminClient
      .from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .single();

    if (error || !book) {
      return errors.notFound('Book');
    }

    const bookData = book.book_data as Record<string, unknown> | null;
    const bookSub = (bookData?.book ?? {}) as Record<string, unknown>;
    const rawThumbnails = (bookSub.thumbnails as ThumbnailEntry[] | undefined) ?? [];

    const filtered = rawThumbnails
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry?.aspectRatio === '16:9')
      .map(({ entry, index }) => {
        const id = buildThumbnailId(entry, index);
        return {
          id,
          imageUrl: entry.imageUrl,
          // Stable admin-only preview URL — avoids stale signed URLs from
          // `imageUrl` and works regardless of backend (GDrive/Supabase).
          previewUrl: `/api/admin/storage/proxy?bookId=${encodeURIComponent(bookId)}&thumbnailId=${encodeURIComponent(id)}`,
          storageRef: entry.storageRef ?? null,
          prompt: entry.prompt ?? null,
          titleText: entry.titleText ?? null,
          subtitleText: entry.subtitleText ?? null,
          generatedAt: entry.generatedAt,
          aspectRatio: entry.aspectRatio,
          presetId: entry.presetId ?? null,
          isAccessible: isThumbnailAccessibleShape(entry.storageRef),
        };
      });

    logger.debug('Listed admin thumbnails', {
      context: CONTEXT,
      metadata: { bookId, total: rawThumbnails.length, returned: filtered.length },
    });

    return successResponse({ thumbnails: filtered });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-book-thumbnails-list',
      apiPath: `${CONTEXT}.GET`,
    });
  }
}
