/**
 * Admin Storage Proxy — stream an existing book asset to the Admin UI.
 *
 * GET /api/admin/storage/proxy?bookId=<uuid>&thumbnailId=<stable-id>
 *
 * Used by the Channel Cover Picker to preview 16:9 thumbnails regardless of
 * whether the `book_data.book.thumbnails[].imageUrl` signed URL has expired.
 * Only exposes data the admin already has read access to via the admin APIs —
 * same authorization boundary as `requireAdmin({ allowModerator: false })`.
 *
 * Google Drive assets are read server-side with the book owner's stored OAuth
 * token (see `downloadFromStorageRef`); the admin receives only the bytes,
 * never the token.
 *
 * @since Story ch02 channel-cover-picker
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { downloadFromStorageRef } from '@/lib/storage/downloadFromStorageRef';
import { StorageAdapterError } from '@/lib/storage/errors';
import {
  findThumbnailById,
  type ThumbnailEntry,
} from '@/lib/cms/thumbnail-picker.utils';

const CONTEXT = 'api/admin/storage/proxy';
const MAX_BYTES = 52428800; // 50 MB — thumbnails only

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: false });
  if (adminError) return adminError;

  const { searchParams } = new URL(req.url);
  const bookId = searchParams.get('bookId');
  const thumbnailId = searchParams.get('thumbnailId');

  if (!bookId || !thumbnailId) {
    return new NextResponse('Missing bookId or thumbnailId', { status: 400 });
  }

  try {
    const adminClient = getAdminClient();

    const { data: book, error } = await adminClient
      .from('cnt_books')
      .select('id, user_id, book_data')
      .eq('id', bookId)
      .single();

    if (error || !book) {
      return new NextResponse('Book not found', { status: 404 });
    }

    const bookData = book.book_data as Record<string, unknown> | null;
    const bookSub = (bookData?.book ?? {}) as Record<string, unknown>;
    const thumbnails = (bookSub.thumbnails as ThumbnailEntry[] | undefined) ?? [];
    const match = findThumbnailById(thumbnails, thumbnailId);

    if (!match || !match.entry.storageRef) {
      return new NextResponse('Thumbnail not found', { status: 404 });
    }

    const downloaded = await downloadFromStorageRef(match.entry.storageRef, {
      adminClient,
      ownerUserId: book.user_id,
      maxBytes: MAX_BYTES,
    });

    return new NextResponse(new Uint8Array(downloaded.buffer), {
      status: 200,
      headers: {
        'Content-Type': downloaded.mimeType,
        'Content-Length': String(downloaded.byteLength),
        // Private cache — preview only shown to admin in the Picker.
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (err) {
    if (err instanceof StorageAdapterError) {
      if (err.code === 'AUTH_REQUIRED' || err.code === 'AUTH_EXPIRED') {
        return new NextResponse("Owner's Google Drive not connected", { status: 403 });
      }
      if (err.code === 'FILE_NOT_FOUND') {
        return new NextResponse('Source file not found', { status: 404 });
      }
    }
    logger.error('[AdminStorageProxy] failed', {
      context: CONTEXT,
      metadata: { bookId, thumbnailId },
      error: err instanceof Error ? err.message : String(err),
    });
    return new NextResponse('Failed to stream file', { status: 500 });
  }
}
