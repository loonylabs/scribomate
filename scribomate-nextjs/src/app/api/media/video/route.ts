/**
 * GET /api/media/video
 *
 * List user-uploaded videos. Returns global videos and optionally per-book videos.
 *
 * Query params:
 *   - bookId (optional): UUID — if provided, returns global + per-book videos
 *
 * Returns:
 *   - videos: array of { id, name, durationSeconds, fileSizeBytes, scope, fileUrl, createdAt }
 *
 * @since User Video Library v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { extractUserVideoMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { logger } from '@/lib/logging';

// =============================================================================
// Types
// =============================================================================

interface UserVideoListItem {
  id: string;
  name: string;
  durationSeconds: number;
  fileSizeBytes: number;
  scope: 'global' | 'book';
  /**
   * Typed media reference. Render via `<GDriveVideo mediaRef={mediaRef}>`
   * or feed to `useGDriveMediaBatch` for the Remotion Player.
   */
  mediaRef: MediaRef | null;
  createdAt: string;
}

// =============================================================================
// GET handler
// =============================================================================

export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user } = await requireAuthWithClient();

    // 2. Parse query params
    const { searchParams } = new URL(request.url);
    const bookId = searchParams.get('bookId');

    // 3. Query sys_jobs_export for user videos
    const adminClient = getAdminClient();

    let query = adminClient
      .from('sys_jobs_export')
      .select('id, book_id, file_url, file_size_bytes, metadata, created_at')
      .eq('user_id', user.id)
      .eq('export_type', 'user-video')
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
      .order('created_at', { ascending: false });

    if (bookId) {
      // Return global (book_id IS NULL) + per-book videos
      query = query.or(`book_id.is.null,book_id.eq.${bookId}`);
    } else {
      // Return only global videos
      query = query.is('book_id', null);
    }

    const { data: jobs, error } = await query;

    if (error) {
      logger.error('[VideoList] Failed to query videos', {
        context: 'api.media.video.list',
        metadata: { userId: user.id, bookId, error: error.message },
      });
      return NextResponse.json(
        { error: 'Failed to fetch video list' },
        { status: 500 }
      );
    }

    // 4. Map to response format (URL generation is async — gather concurrently)
    const videoEntries = await Promise.all(
      (jobs || []).map(async (job) => {
        const videoMeta = extractUserVideoMetadata(job.metadata as any);
        if (!videoMeta) return null;

        return {
          id: job.id,
          name: videoMeta.name,
          durationSeconds: videoMeta.duration_seconds,
          fileSizeBytes: job.file_size_bytes || 0,
          scope: videoMeta.scope,
          mediaRef: buildMediaRef(job, 'user-video'),
          createdAt: job.created_at,
        };
      })
    );
    const videos: UserVideoListItem[] = videoEntries.filter(
      (v): v is UserVideoListItem => v !== null
    );

    return NextResponse.json({
      success: true,
      data: { videos },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'list-videos',
      apiPath: 'api/media/video.GET',
    });
  }
}
