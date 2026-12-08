/**
 * GET /api/media/audio
 *
 * List user-uploaded audio files. Returns global audio and optionally per-book audio.
 *
 * Query params:
 *   - bookId (optional): UUID — if provided, returns global + per-book audio
 *
 * Returns:
 *   - audioFiles: array of { id, name, durationSeconds, fileSizeBytes, scope, fileUrl, format, createdAt }
 *
 * Pattern: Mirrors /api/media/video (list route).
 *
 * @since User Audio Library v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { extractUserAudioMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { logger } from '@/lib/logging';

// =============================================================================
// Types
// =============================================================================

interface UserAudioListItem {
  id: string;
  name: string;
  durationSeconds: number;
  fileSizeBytes: number;
  scope: 'global' | 'book';
  /**
   * Typed media reference. Render via `<GDriveAudio mediaRef={mediaRef}>`
   * (or feed to the Remotion batch resolver). No Railway egress.
   */
  mediaRef: MediaRef | null;
  format: string;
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

    // 3. Query sys_jobs_export for user audio
    const adminClient = getAdminClient();

    let query = adminClient
      .from('sys_jobs_export')
      .select('id, book_id, file_url, file_size_bytes, metadata, created_at')
      .eq('user_id', user.id)
      .eq('export_type', 'user-audio')
      .eq('status', 'COMPLETED')
      // Exclude soft-deleted entries (metadata.deleted = true)
      .or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
      .order('created_at', { ascending: false });

    if (bookId) {
      // Return global (book_id IS NULL) + per-book audio
      query = query.or(`book_id.is.null,book_id.eq.${bookId}`);
    } else {
      // Return only global audio
      query = query.is('book_id', null);
    }

    const { data: jobs, error } = await query;

    if (error) {
      logger.error('[AudioList] Failed to query audio files', {
        context: 'api.media.audio.list',
        metadata: { userId: user.id, bookId, error: error.message },
      });
      return NextResponse.json(
        { error: 'Failed to fetch audio list' },
        { status: 500 },
      );
    }

    // 4. Map to response format (URL generation is async — gather concurrently)
    const audioEntries = await Promise.all(
      (jobs || []).map(async (job) => {
        const audioMeta = extractUserAudioMetadata(job.metadata as any);
        if (!audioMeta) return null;

        return {
          id: job.id,
          name: audioMeta.name,
          durationSeconds: audioMeta.duration_seconds,
          fileSizeBytes: job.file_size_bytes || 0,
          scope: audioMeta.scope,
          mediaRef: buildMediaRef(job, 'audio-asset-music'),
          format: audioMeta.format,
          createdAt: job.created_at,
        };
      })
    );
    const audioFiles: UserAudioListItem[] = audioEntries.filter(
      (a): a is UserAudioListItem => a !== null
    );

    return NextResponse.json({
      success: true,
      data: { audioFiles },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'list-audio',
      apiPath: 'api/media/audio.GET',
    });
  }
}
