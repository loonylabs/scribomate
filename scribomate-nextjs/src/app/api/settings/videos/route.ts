/**
 * GET /api/settings/videos
 *
 * Returns all user's videos across all books with pagination.
 * Supports filtering by book and export type.
 *
 * Video types:
 * - moment-video: Generated from a single moment/scene
 * - story-video: Full story video export (Remotion)
 * - user-video: User-uploaded video files
 *
 * @since Media Gallery Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import {
  videoGalleryQuerySchema,
  type GalleryVideo,
  type VideoBookSummary,
  type VideoGalleryResponse,
} from '@/lib/api/schemas/settings.schema';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

/** Video export types */
const VIDEO_EXPORT_TYPES = ['moment-video', 'story-video', 'user-video'] as const;

/**
 * Type for sys_jobs_export row with optional joined book data
 */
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

/**
 * GET handler - Fetch user's video gallery
 */
export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Parse and validate query parameters
    const { searchParams } = new URL(request.url);
    const queryResult = videoGalleryQuerySchema.safeParse({
      bookId: searchParams.get('bookId') || undefined,
      limit: searchParams.get('limit') || 50,
      offset: searchParams.get('offset') || 0,
      exportType: searchParams.get('exportType') || undefined,
    });

    if (!queryResult.success) {
      const firstIssue = queryResult.error.issues[0];
      return errors.validation(firstIssue?.message || 'Invalid query parameters');
    }

    const { bookId, limit, offset, exportType } = queryResult.data;
    const adminClient = getAdminClient();

    // 3. Build query for videos
    // user-video can have book_id = NULL (global scope), so we use left join
    let videoQuery = adminClient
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
      .in('export_type', exportType ? [exportType] : [...VIDEO_EXPORT_TYPES])
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
      .order('created_at', { ascending: false });

    // Filter by book if specified
    if (bookId) {
      videoQuery = videoQuery.or(`book_id.eq.${bookId},book_id.is.null`);
    }

    // Apply pagination
    videoQuery = videoQuery.range(offset, offset + limit - 1);

    // 4. Execute query
    const { data: rawVideos, error: videosError } = await videoQuery;
    const videos = rawVideos as unknown as ExportJobWithBook[] | null;

    if (videosError) {
      logger.error('[Video Gallery] Failed to fetch videos', {
        context: 'api/settings/videos',
        metadata: { error: videosError.message, userId: user.id },
      });
      throw new Error(`Failed to fetch videos: ${videosError.message}`);
    }

    // 5. Get total count
    let countQuery = adminClient
      .from('sys_jobs_export')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .in('export_type', exportType ? [exportType] : [...VIDEO_EXPORT_TYPES])
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true');

    if (bookId) {
      countQuery = countQuery.or(`book_id.eq.${bookId},book_id.is.null`);
    }

    const { count: totalCount, error: countError } = await countQuery;

    if (countError) {
      logger.warn('[Video Gallery] Failed to get total count', {
        context: 'api/settings/videos',
        metadata: { error: countError.message },
      });
    }

    // 6. Get books with video counts for filter dropdown
    const { data: bookCounts, error: bookCountsError } = await adminClient
      .from('sys_jobs_export')
      .select(`
        book_id,
        cnt_books!inner (
          id,
          title
        )
      `)
      .eq('user_id', user.id)
      .in('export_type', [...VIDEO_EXPORT_TYPES])
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
      .not('book_id', 'is', null);

    if (bookCountsError) {
      logger.warn('[Video Gallery] Failed to get book counts', {
        context: 'api/settings/videos',
        metadata: { error: bookCountsError.message },
      });
    }

    // Aggregate book counts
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

    const books: VideoBookSummary[] = Array.from(bookCountMap.entries()).map(
      ([id, { title, count }]) => ({ id, title, videoCount: count })
    );

    // 7. Format response — Save-As URL is always direct Google-Drive
    //    (zero Railway egress). For in-browser playback, UI consumers
    //    should derive a `MediaRef` from the persisted storage path and
    //    render via `<GDriveVideo>`; the route does not include a
    //    streaming URL anymore.
    const videoEntries = await Promise.all(
      (videos || [])
        .filter((v) => !(v.metadata as Record<string, unknown> | null)?.deleted)
        .map(async (vid): Promise<GalleryVideo | null> => {
          const url = buildDownloadUrl(vid);
          if (!url) return null;

          const book = vid.cnt_books;
          const meta = vid.metadata as Record<string, any> | null;

          let videoMeta: GalleryVideo['metadata'] = undefined;
          if (vid.export_type === 'user-video' && meta?.userVideo) {
            videoMeta = {
              name: meta.userVideo.name,
              durationSeconds: meta.userVideo.duration_seconds,
              format: meta.userVideo.format,
              scope: meta.userVideo.scope,
            };
          } else if (vid.export_type === 'moment-video' && meta?.video) {
            videoMeta = {
              durationSeconds: meta.video.duration_seconds,
              aspectRatio: meta.video.aspect_ratio,
              sectionId: meta.video.section_id,
              momentId: meta.video.moment_id,
            };
          } else if (vid.export_type === 'story-video' && meta?.storyVideo) {
            videoMeta = {
              durationSeconds: meta.storyVideo.duration_seconds,
              aspectRatio: meta.storyVideo.aspect_ratio,
            };
          }

          return {
            id: vid.id,
            bookId: vid.book_id,
            bookTitle: book?.title || 'Global',
            exportType: vid.export_type as GalleryVideo['exportType'],
            fileUrl: url,
            createdAt: vid.created_at,
            fileSizeBytes: vid.file_size_bytes,
            metadata: videoMeta,
          };
        })
    );
    const formattedVideos: GalleryVideo[] = videoEntries.filter(
      (v): v is GalleryVideo => v !== null
    );

    // 8. Build response
    const response: VideoGalleryResponse = {
      videos: formattedVideos,
      books,
      stats: {
        totalVideos: totalCount ?? formattedVideos.length,
      },
      pagination: {
        limit,
        offset,
        total: totalCount ?? formattedVideos.length,
        hasMore: offset + formattedVideos.length < (totalCount ?? formattedVideos.length),
      },
    };

    logger.info('[Video Gallery] Fetched videos', {
      context: 'api/settings/videos',
      metadata: {
        userId: user.id,
        videoCount: formattedVideos.length,
        bookFilter: bookId || 'all',
      },
    });

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Video Gallery] Error fetching gallery', {
      context: 'api/settings/videos',
      metadata: { error: errorMessage },
    });
    return errors.internal();
  }
}
