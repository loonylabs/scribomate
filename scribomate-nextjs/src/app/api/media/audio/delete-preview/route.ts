/**
 * GET /api/media/audio/delete-preview
 *
 * Returns a preview of what will happen when a user audio file is deleted.
 * Finds all SFX timeline usages across the user's books.
 *
 * Query params:
 *   - jobId: UUID of the sys_jobs_export record
 *
 * Pattern: Mirrors /api/media/video/delete-preview — same query structure,
 * but searches for SFX clips (sfxUrl) instead of video clips (videoUrl).
 *
 * @since User Audio Library v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';
import { getStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { findAudioClipsInBookData } from '@/lib/api/mediaClipHelpers';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

// =============================================================================
// Types
// =============================================================================

interface AudioUsage {
  bookId: string;
  bookTitle: string;
  clipIds: string[];
  clipCount: number;
}

// =============================================================================
// GET handler
// =============================================================================

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireAuthWithClient();

    // 1. Parse jobId
    const { searchParams } = new URL(request.url);
    const jobIdRaw = searchParams.get('jobId');
    const jobIdResult = uuidSchema.safeParse(jobIdRaw);
    if (!jobIdResult.success) {
      return errors.validation('Invalid or missing jobId');
    }
    const jobId = jobIdResult.data;

    const adminClient = getAdminClient();

    // 2. Fetch the job
    const { data: job, error: fetchError } = await adminClient
      .from('sys_jobs_export')
      .select('id, export_type, file_url, metadata, user_id')
      .eq('id', jobId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !job) {
      return errors.notFound('Audio file');
    }

    if (job.export_type !== 'user-audio') {
      return errors.validation('Job is not a user audio upload');
    }

    // 3. Extract fileId from storage ref
    const metadata = job.metadata as ExportJobMetadata | null;
    const storageRef = metadata ? getStorageRef(metadata) : null;
    const fileId = storageRef?.provider === 'google_drive' ? storageRef.fileId : null;

    // 4. Get audio name
    const meta = job.metadata as Record<string, any> | null;
    const audioName = meta?.userAudio?.name || 'Audio';

    // 5. Find usages in all user's books
    const usages: AudioUsage[] = [];

    if (fileId) {
      const { data: books, error: booksError } = await adminClient
        .from('cnt_books')
        .select('id, title, book_data')
        .eq('user_id', user.id);

      if (booksError) {
        logger.warn('[audio-delete-preview] Failed to fetch books', {
          context: 'api/media/audio/delete-preview',
          metadata: { error: booksError.message },
        });
      }

      for (const book of books || []) {
        const bookData = book.book_data as Record<string, any> | null;
        if (!bookData) continue;

        const clipIds = findAudioClipsInBookData(bookData, fileId);
        if (clipIds.length > 0) {
          usages.push({
            bookId: book.id,
            bookTitle: book.title || 'Untitled',
            clipIds,
            clipCount: clipIds.length,
          });
        }
      }
    }

    return NextResponse.json({
      audio: {
        id: job.id,
        name: audioName,
        exportType: job.export_type,
      },
      usages,
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'audio-delete-preview',
      apiPath: 'api/media/audio/delete-preview.GET',
    });
  }
}
