/**
 * POST /api/media/audio/delete
 *
 * Deletes a user-uploaded audio file.
 *
 * Delete logic:
 * - Remove SFX clips from specified book timelines (if removeFromTimelines provided)
 * - Delete file from GDrive via StorageRef
 * - Soft-delete sys_jobs_export row (file_url=null, metadata.deleted=true)
 * - Billing fields (credits_deducted, cost_dollars) are preserved
 *
 * Pattern: Mirrors /api/media/video/delete — same timeline cleanup, GDrive deletion,
 * and soft-delete strategy. The only difference: searches for SFX clips (sfxUrl)
 * instead of video clips (videoUrl).
 *
 * @since User Audio Library v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { deleteAudioSchema } from '@/lib/api/schemas/settings.schema';
import { getAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { getStorageRef, getStorageProvider as getStorageProviderFromMetadata } from '@/lib/services/exports/storageMetadataHelpers';
import { getStorageProvider } from '@/lib/storage';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
// Clip helpers moved out of this route.ts in 2026-05-25 (Next.js 16 rejects
// non-handler exports from route files). All four shared functions live in
// the consolidated module:
import {
  findAudioClipsInBookData,
  removeAudioClipsFromBookData as removeClipsFromBookData,
} from '@/lib/api/mediaClipHelpers';

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user } = await requireAuthWithClient();

    // 2. Parse & validate body
    const body = await request.json();
    const parseResult = deleteAudioSchema.safeParse(body);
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
      return errors.notFound('Audio file');
    }

    // 4. Verify it's a user-audio type
    if (job.export_type !== 'user-audio') {
      return errors.validation('Job is not a user audio upload');
    }

    // 5. Check if already deleted
    const metadata = job.metadata as Record<string, any> | null;
    if (metadata?.deleted || !job.file_url) {
      return errors.validation('Audio file is already deleted');
    }

    // 6. Remove from timelines if requested
    let timelinesCleaned = 0;
    if (removeFromTimelines && removeFromTimelines.length > 0) {
      const typedMeta = metadata as ExportJobMetadata | null;
      const storageRef = typedMeta ? getStorageRef(typedMeta) : null;
      const fileId = storageRef?.provider === 'google_drive' ? storageRef.fileId : null;

      if (fileId) {
        const { data: books, error: booksError } = await adminClient
          .from('cnt_books')
          .select('id, book_data, version')
          .eq('user_id', user.id)
          .in('id', removeFromTimelines);

        if (booksError) {
          logger.warn('[delete-audio] Failed to fetch books for timeline cleanup', {
            context: 'api/media/audio/delete',
            metadata: { error: booksError.message },
          });
        }

        for (const book of books || []) {
          const bookData = book.book_data as Record<string, any> | null;
          if (!bookData) continue;

          const clipIds = findAudioClipsInBookData(bookData, fileId);
          if (clipIds.length === 0) continue;

          const updatedBookData = removeClipsFromBookData(bookData, new Set(clipIds));
          if (!updatedBookData) continue;

          const { error: updateError } = await adminClient
            .from('cnt_books')
            .update({
              book_data: updatedBookData,
              version: ((book as any).version || 0) + 1,
            })
            .eq('id', book.id)
            .eq('user_id', user.id);

          if (updateError) {
            logger.error('[delete-audio] Failed to update book timeline', {
              context: 'api/media/audio/delete',
              metadata: { bookId: book.id, error: updateError.message },
            });
          } else {
            timelinesCleaned++;
            logger.info('[delete-audio] Removed SFX clips from timeline', {
              context: 'api/media/audio/delete',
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

        let authToken: string | undefined;
        if (provider === 'google_drive') {
          const supabase = await createClient();
          const token = await getValidTokenWithLiveCheck(supabase, user.id, 'google');
          if (!token) {
            logger.warn('[delete-audio] No valid Google OAuth token — cannot delete from GDrive', {
              context: 'api/media/audio/delete',
              metadata: { jobId },
            });
          }
          authToken = token || undefined;
        }

        await adapter.deleteFile(storageRef, authToken);
      } catch (error) {
        // Non-fatal: log warning but continue with soft-delete
        logger.warn('[delete-audio] Storage file deletion failed (non-fatal)', {
          context: 'api/media/audio/delete',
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
      logger.error('[delete-audio] Failed to soft-delete job', {
        context: 'api/media/audio/delete',
        metadata: { jobId, error: updateError.message },
      });
      return errors.internal('Failed to delete audio file');
    }

    logger.info('[delete-audio] Audio file deleted', {
      context: 'api/media/audio/delete',
      metadata: { jobId, userId: user.id, timelinesCleaned },
    });

    return NextResponse.json({
      success: true,
      type: job.export_type,
      jobId,
      timelinesCleaned,
    }, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'delete-audio',
      apiPath: 'api/media/audio/delete.POST',
    });
  }
}
