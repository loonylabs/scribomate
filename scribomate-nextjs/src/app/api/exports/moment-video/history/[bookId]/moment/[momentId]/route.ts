/**
 * GET /api/exports/moment-video/history/{bookId}/moment/{momentId}
 *
 * Returns ALL completed video jobs for a specific moment with fresh signed URLs.
 * Used by the VideoSwapModal to show alternative videos the user can select from.
 *
 * @since TTV Gallery Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { logger } from '@/lib/logging';
import { getAdminClient } from '@/lib/supabase/admin';
import { extractVideoMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { getStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { CACHE_POLICIES } from '@/lib/storage/cachePolicy.config';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

// =============================================================================
// Response Types
// =============================================================================

export interface HistoryVideo {
  id: string;
  /**
   * Typed media reference. Consumers render via
   * `<GDriveVideo mediaRef={mediaRef}>` (or feed the array to
   * `useGDriveMediaBatch` for the Remotion Player). No Railway egress.
   */
  mediaRef: MediaRef | null;
  storagePath: string;
  prompt?: string;
  model?: string;
  durationSeconds?: number;
  aspectRatio?: string;
  hasAudio?: boolean;
  createdAt: string;
  isCurrent: boolean;
}

interface VideoHistoryResponse {
  videos: HistoryVideo[];
  momentId: string;
}

// =============================================================================
// API Handler
// =============================================================================

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string; momentId: string }> }
) {
  try {
    // 1. Authenticate user
    const { user } = await requireAuthWithClient();

    // 2. Await params (Next.js 15+)
    const { bookId, momentId } = await params;

    if (!bookId || !momentId) {
      return errors.validation('bookId and momentId are required');
    }

    // 3. Get admin client for storage operations
    const adminClient = getAdminClient();

    // 4. Verify book belongs to user
    const { data: book, error: bookError } = await adminClient
      .from('cnt_books')
      .select('id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    // 5. Query ALL completed video export jobs for this moment
    const { data: jobs, error: jobsError } = await adminClient
      .from('sys_jobs_export')
      .select('id, file_url, created_at, metadata')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .eq('export_type', 'moment-video')
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false });

    if (jobsError) {
      logger.error('[Video History] Failed to fetch jobs', {
        context: 'api/exports/moment-video/history/moment',
        metadata: { error: jobsError.message, userId: user.id, bookId, momentId },
      });
      throw new Error(`Failed to fetch video history: ${jobsError.message}`);
    }

    // 6. Filter jobs by moment_id in metadata
    interface JobWithMetadata {
      id: string;
      file_url: string | null;
      created_at: string;
      metadata: Record<string, unknown> | null;
    }

    const typedJobs = jobs as unknown as JobWithMetadata[] | null;
    const filteredJobs = (typedJobs || []).filter((job) => {
      const videoMeta = extractVideoMetadata(job.metadata as any);
      return videoMeta?.moment_id === momentId;
    });

    // 7. The most recent completed job is "current"
    const currentJobId = filteredJobs.length > 0 ? filteredJobs[0].id : null;

    // 8. Generate fresh signed URLs for all videos
    const videos: HistoryVideo[] = await Promise.all(
      filteredJobs.map(async (job) => {
        const videoMeta = extractVideoMetadata(job.metadata as any);
        const jobMetadata = job.metadata as any;

        // Build a typed MediaRef directly — only google_drive is supported
        // for video; supabase storage was deprecated for video assets.
        const storageRef = getStorageRef(jobMetadata);
        let mediaRef: MediaRef | null = null;
        let storagePath = '';

        if (storageRef && storageRef.provider === 'google_drive') {
          mediaRef = {
            kind: 'gdrive',
            fileId: storageRef.fileId,
            mimeType: storageRef.mimeType,
            cachePolicy: CACHE_POLICIES['moment-video'],
          };
          storagePath = videoMeta?.storage_path || storageRef.fileId;
        }

        return {
          id: job.id,
          mediaRef,
          storagePath,
          prompt: videoMeta?.prompt ?? undefined,
          model: videoMeta?.model ?? undefined,
          durationSeconds: videoMeta?.duration_seconds ?? undefined,
          aspectRatio: videoMeta?.aspect_ratio ?? undefined,
          hasAudio: videoMeta?.has_audio ?? undefined,
          createdAt: job.created_at,
          isCurrent: job.id === currentJobId,
        };
      })
    );

    // 9. Filter out videos without resolvable media (no GDrive ref)
    const validVideos = videos.filter((v) => v.mediaRef !== null);

    logger.info('[Video History] Fetched video history for moment', {
      context: 'api/exports/moment-video/history/moment',
      metadata: {
        userId: user.id,
        bookId,
        momentId,
        totalFound: filteredJobs.length,
        validVideos: validVideos.length,
      },
    });

    const response: VideoHistoryResponse = {
      videos: validVideos,
      momentId,
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'video-history-moment',
      apiPath: 'api/exports/moment-video/history/[bookId]/moment/[momentId].GET',
    });
  }
}
