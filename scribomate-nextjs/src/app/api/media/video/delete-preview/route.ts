/**
 * GET /api/media/video/delete-preview
 *
 * Returns a preview of what will happen when a video is deleted.
 * Finds all timeline usages across all user's books.
 *
 * Query params:
 *   - jobId: UUID of the sys_jobs_export record
 *
 * Response:
 *   - video: { id, name, exportType }
 *   - usages: Array of { bookId, bookTitle, clipIds[], clipCount }
 *
 * @since Media Gallery Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
// Clip helpers moved out of route.ts (Next.js 16 forbids non-handler exports).
import { findVideoClipsInBookData } from '@/lib/api/mediaClipHelpers';

// =============================================================================
// Types
// =============================================================================

interface VideoUsage {
  bookId: string;
  bookTitle: string;
  clipIds: string[];
  clipCount: number;
}

interface DeletePreviewResponse {
  video: {
    id: string;
    name: string;
    exportType: string;
  };
  usages: VideoUsage[];
}

/**
 * Get a display name for a video from its metadata.
 */
function getVideoName(metadata: Record<string, any> | null, exportType: string): string {
  if (metadata?.userVideo?.name) return metadata.userVideo.name;
  if (metadata?.video?.moment_id) return `Moment Video`;
  if (metadata?.storyVideo) return `Story Video`;
  return exportType;
}

// =============================================================================
// GET handler
// =============================================================================

export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user } = await requireAuthWithClient();

    // 2. Parse jobId
    const { searchParams } = new URL(request.url);
    const jobIdRaw = searchParams.get('jobId');
    const parseResult = uuidSchema.safeParse(jobIdRaw);
    if (!parseResult.success) {
      return errors.validation('Invalid or missing jobId');
    }
    const jobId = parseResult.data;

    const adminClient = getAdminClient();

    // 3. Fetch the video job
    const { data: job, error: fetchError } = await adminClient
      .from('sys_jobs_export')
      .select('id, export_type, file_url, metadata')
      .eq('id', jobId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !job) {
      return errors.notFound('Video');
    }

    const metadata = job.metadata as Record<string, any> | null;
    const typedMetadata = metadata as ExportJobMetadata | null;

    // 4. Get the GDrive fileId from metadata
    const fileId = typedMetadata && 'storage' in typedMetadata
      ? (typedMetadata as any).storage?.id
      : null;

    if (!fileId) {
      // No storage ref — no usages to find (legacy or non-GDrive)
      return NextResponse.json({
        video: {
          id: job.id,
          name: getVideoName(metadata, job.export_type),
          exportType: job.export_type,
        },
        usages: [],
      } satisfies DeletePreviewResponse);
    }

    // 5. Find all books that reference this fileId in their timeline
    const { data: books, error: booksError } = await adminClient
      .from('cnt_books')
      .select('id, title, book_data')
      .eq('user_id', user.id);

    if (booksError) {
      logger.error('[delete-preview] Failed to fetch books', {
        context: 'api/media/video/delete-preview',
        metadata: { error: booksError.message },
      });
      throw new Error('Failed to fetch books');
    }

    // 6. Search each book's timeline for clips referencing this video
    const usages: VideoUsage[] = [];

    for (const book of books || []) {
      const bookData = book.book_data as Record<string, any> | null;
      if (!bookData) continue;

      const clipIds = findVideoClipsInBookData(bookData, fileId);
      if (clipIds.length > 0) {
        usages.push({
          bookId: book.id,
          bookTitle: book.title || 'Untitled',
          clipIds,
          clipCount: clipIds.length,
        });
      }
    }

    // 7. Return preview
    const response: DeletePreviewResponse = {
      video: {
        id: job.id,
        name: getVideoName(metadata, job.export_type),
        exportType: job.export_type,
      },
      usages,
    };

    logger.info('[delete-preview] Preview generated', {
      context: 'api/media/video/delete-preview',
      metadata: {
        jobId,
        usageCount: usages.length,
        totalClips: usages.reduce((sum, u) => sum + u.clipCount, 0),
      },
    });

    return NextResponse.json(response);
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'video-delete-preview',
      apiPath: 'api/media/video/delete-preview.GET',
    });
  }
}
