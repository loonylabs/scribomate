/**
 * GET /api/settings/audio
 *
 * Returns all user's uploaded audio files with pagination.
 * Supports filtering by book.
 *
 * Pattern: Mirrors /api/settings/videos — same query structure, pagination, and book filtering.
 *
 * @since User Audio Library v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import {
  audioGalleryQuerySchema,
  type GalleryAudio,
  type AudioBookSummary,
  type AudioGalleryResponse,
} from '@/lib/api/schemas/settings.schema';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';

/** Audio export type */
const AUDIO_EXPORT_TYPE = 'user-audio';

interface ExportJobWithBook {
  id: string;
  book_id: string | null;
  export_type: string;
  file_url: string | null;
  file_size_bytes: number | null;
  created_at: string;
  metadata: ExportJobMetadata | null;
  cnt_books: { id: string; title: string } | null;
}

export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Parse query params
    const { searchParams } = new URL(request.url);
    const queryResult = audioGalleryQuerySchema.safeParse({
      bookId: searchParams.get('bookId') || undefined,
      limit: searchParams.get('limit') || 50,
      offset: searchParams.get('offset') || 0,
    });

    if (!queryResult.success) {
      return errors.validation(queryResult.error.issues[0]?.message || 'Invalid query parameters');
    }

    const { bookId, limit, offset } = queryResult.data;
    const adminClient = getAdminClient();

    // 3. Query audio files
    let audioQuery = adminClient
      .from('sys_jobs_export')
      .select(`
        id,
        book_id,
        export_type,
        file_url,
        file_size_bytes,
        created_at,
        metadata,
        cnt_books (
          id,
          title
        )
      `)
      .eq('user_id', user.id)
      .eq('export_type', AUDIO_EXPORT_TYPE)
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
      .order('created_at', { ascending: false });

    if (bookId) {
      audioQuery = audioQuery.or(`book_id.eq.${bookId},book_id.is.null`);
    }

    audioQuery = audioQuery.range(offset, offset + limit - 1);

    const { data: rawAudio, error: audioError } = await audioQuery;
    const audioJobs = rawAudio as unknown as ExportJobWithBook[] | null;

    if (audioError) {
      logger.error('[Audio Gallery] Failed to fetch audio', {
        context: 'api/settings/audio',
        metadata: { error: audioError.message, userId: user.id },
      });
      throw new Error(`Failed to fetch audio: ${audioError.message}`);
    }

    // 4. Total count
    let countQuery = adminClient
      .from('sys_jobs_export')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('export_type', AUDIO_EXPORT_TYPE)
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true');

    if (bookId) {
      countQuery = countQuery.or(`book_id.eq.${bookId},book_id.is.null`);
    }

    const { count: totalCount } = await countQuery;

    // 5. Book counts for filter dropdown
    const { data: bookCounts } = await adminClient
      .from('sys_jobs_export')
      .select(`
        book_id,
        cnt_books!inner (
          id,
          title
        )
      `)
      .eq('user_id', user.id)
      .eq('export_type', AUDIO_EXPORT_TYPE)
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
      .not('book_id', 'is', null);

    type BookCountItem = { book_id: string; cnt_books: { id: string; title: string } | null };
    const typedBookCounts = bookCounts as unknown as BookCountItem[] | null;

    const bookCountMap = new Map<string, { title: string; count: number }>();
    if (typedBookCounts) {
      for (const item of typedBookCounts) {
        const book = item.cnt_books;
        if (book && item.book_id) {
          const existing = bookCountMap.get(item.book_id);
          if (existing) {
            existing.count++;
          } else {
            bookCountMap.set(item.book_id, { title: book.title || 'Untitled', count: 1 });
          }
        }
      }
    }

    const books: AudioBookSummary[] = Array.from(bookCountMap.entries()).map(
      ([id, { title, count }]) => ({ id, title, audioCount: count }),
    );

    // 6. Format response — gallery entries carry both a typed `mediaRef` (so
    //    UI can render via `<GDriveAudio>` for in-browser playback) and a
    //    `downloadUrl` (direct Google-Drive Save-As). Schema-required `url`
    //    holds the download URL so existing consumers keep working.
    const audioEntries = await Promise.all(
      (audioJobs || [])
        .filter((j) => !(j.metadata as Record<string, unknown> | null)?.deleted)
        .map(async (job): Promise<GalleryAudio | null> => {
          const mediaRef = buildMediaRef(job, 'audio-asset-music');
          const url = buildDownloadUrl(job);
          if (!url) return null;

          const book = job.cnt_books;
          const meta = job.metadata as Record<string, any> | null;

          let audioMeta: GalleryAudio['metadata'] = undefined;
          if (meta?.userAudio) {
            audioMeta = {
              name: meta.userAudio.name,
              durationSeconds: meta.userAudio.duration_seconds,
              format: meta.userAudio.format,
              scope: meta.userAudio.scope,
            };
          }

          return {
            id: job.id,
            bookId: job.book_id,
            bookTitle: book?.title || 'Global',
            fileUrl: url,
            createdAt: job.created_at,
            fileSizeBytes: job.file_size_bytes,
            metadata: audioMeta,
          };
        })
    );
    const formattedAudio: GalleryAudio[] = audioEntries.filter(
      (a): a is GalleryAudio => a !== null
    );

    const response: AudioGalleryResponse = {
      audioFiles: formattedAudio,
      books,
      stats: { totalAudio: totalCount ?? formattedAudio.length },
      pagination: {
        limit,
        offset,
        total: totalCount ?? formattedAudio.length,
        hasMore: offset + formattedAudio.length < (totalCount ?? formattedAudio.length),
      },
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Audio Gallery] Error fetching gallery', {
      context: 'api/settings/audio',
      metadata: { error: errorMessage },
    });
    return errors.internal();
  }
}
