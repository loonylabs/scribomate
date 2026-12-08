/**
 * POST /api/media/video/delete
 *
 * Deletes a video (user-uploaded, moment-video, or story-video).
 *
 * Delete logic:
 * - Remove video clips from specified book timelines (if removeFromTimelines provided)
 * - Delete file from GDrive via StorageRef
 * - Soft-delete sys_jobs_export row (file_url=null, metadata.deleted=true)
 * - Billing fields (credits_deducted, cost_dollars) are preserved
 *
 * @since Media Gallery Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { deleteVideoSchema } from '@/lib/api/schemas/settings.schema';
import { getStorageRef, getStorageProvider as getStorageProviderFromMetadata } from '@/lib/services/exports/storageMetadataHelpers';
import { getStorageProvider } from '@/lib/storage';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
// Clip helpers moved out of route.ts (Next.js 16 forbids non-handler exports).
import {
  findVideoClipsInBookData,
  removeVideoClipsFromBookData,
} from '@/lib/api/mediaClipHelpers';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

/** Video export types that can be deleted */
const VIDEO_EXPORT_TYPES = ['moment-video', 'story-video', 'user-video'] as const;

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user } = await requireAuthWithClient();

    // 2. Parse & validate body
    const body = await request.json();
    const parseResult = deleteVideoSchema.safeParse(body);
    if (!parseResult.success) {
      return errors.validation(parseResult.error.issues[0]?.message || 'Invalid request body');
    }

    const { jobId, removeFromTimelines } = parseResult.data;
    const adminClient = getAdminClient();

    // 3. Fetch the job and verify ownership
    const { data: job, error: fetchError } = await adminClient
      .from('sys_jobs_export')
      .select('id, export_type, file_url, metadata, user_id')
      .eq('id', jobId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !job) {
      return errors.notFound('Video');
    }

    // 4. Verify it's a video type
    if (!VIDEO_EXPORT_TYPES.includes(job.export_type as any)) {
      return errors.validation('Job is not a video export');
    }

    // 5. Check if already deleted
    const metadata = job.metadata as Record<string, any> | null;
    if (metadata?.deleted || !job.file_url) {
      return errors.validation('Video is already deleted');
    }

    // 6. Remove from timelines if requested
    let timelinesCleaned = 0;
    if (removeFromTimelines && removeFromTimelines.length > 0) {
      const typedMeta = metadata as ExportJobMetadata | null;
      const fileId = typedMeta && 'storage' in typedMeta
        ? (typedMeta as any).storage?.id
        : null;

      if (fileId) {
        // Fetch the specified books
        const { data: books, error: booksError } = await adminClient
          .from('cnt_books')
          .select('id, book_data, version')
          .eq('user_id', user.id)
          .in('id', removeFromTimelines);

        if (booksError) {
          logger.warn('[delete-video] Failed to fetch books for timeline cleanup', {
            context: 'api/media/video/delete',
            metadata: { error: booksError.message },
          });
        }

        for (const book of books || []) {
          const bookData = book.book_data as Record<string, any> | null;
          if (!bookData) continue;

          // Find clip IDs for this video in this book
          const clipIds = findVideoClipsInBookData(bookData, fileId);
          if (clipIds.length === 0) continue;

          // Remove clips
          const updatedBookData = removeVideoClipsFromBookData(
            bookData,
            new Set(clipIds)
          );
          if (!updatedBookData) continue;

          // Save updated book_data
          const { error: updateError } = await adminClient
            .from('cnt_books')
            .update({
              book_data: updatedBookData,
              version: ((book as any).version || 0) + 1,
            })
            .eq('id', book.id)
            .eq('user_id', user.id);

          if (updateError) {
            logger.error('[delete-video] Failed to update book timeline', {
              context: 'api/media/video/delete',
              metadata: { bookId: book.id, error: updateError.message },
            });
          } else {
            timelinesCleaned++;
            logger.info('[delete-video] Removed video clips from timeline', {
              context: 'api/media/video/delete',
              metadata: { bookId: book.id, clipsRemoved: clipIds.length },
            });
          }
        }
      }
    }

    // 7. Delete storage file (GDrive)
    const typedMetadata = metadata as ExportJobMetadata | null;
    const storageRef = typedMetadata ? getStorageRef(typedMetadata) : null;

    if (storageRef) {
      try {
        const provider = getStorageProviderFromMetadata(typedMetadata!) || 'google_drive';
        const adapter = getStorageProvider(provider);

        // Resolve OAuth token for GDrive deletion
        let authToken: string | undefined;
        if (provider === 'google_drive') {
          const supabase = await createClient();
          const token = await getValidTokenWithLiveCheck(supabase, user.id, 'google');
          if (!token) {
            logger.warn('[delete-video] No valid Google OAuth token — cannot delete from GDrive', {
              context: 'api/media/video/delete',
              metadata: { jobId },
            });
          }
          authToken = token || undefined;
        }

        await adapter.deleteFile(storageRef, authToken);
      } catch (error) {
        // Non-fatal: log warning but continue with soft-delete
        logger.warn('[delete-video] Storage file deletion failed (non-fatal)', {
          context: 'api/media/video/delete',
          metadata: {
            jobId,
            error: error instanceof Error ? error.message : 'Unknown',
          },
        });
      }
    }

    // 8. Soft-delete: null out file_url, set metadata.deleted = true
    const updatedMetadata = { ...(metadata || {}), deleted: true };
    const { error: updateError } = await adminClient
      .from('sys_jobs_export')
      .update({
        file_url: null,
        metadata: updatedMetadata,
      })
      .eq('id', jobId)
      .eq('user_id', user.id);

    if (updateError) {
      logger.error('[delete-video] Failed to soft-delete job', {
        context: 'api/media/video/delete',
        metadata: { jobId, error: updateError.message },
      });
      return errors.internal('Failed to delete video');
    }

    logger.info('[delete-video] Video deleted', {
      context: 'api/media/video/delete',
      metadata: {
        jobId,
        exportType: job.export_type,
        userId: user.id,
        timelinesCleaned,
      },
    });

    return NextResponse.json({
      success: true,
      type: job.export_type,
      jobId,
      timelinesCleaned,
    }, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'delete-video',
      apiPath: 'api/media/video/delete.POST',
    });
  }
}
