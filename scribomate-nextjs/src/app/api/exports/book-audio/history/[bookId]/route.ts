/**
 * GET /api/exports/book-audio/history/{bookId}
 *
 * Fetches the most recent COMPLETED full book audio export for a book.
 * Returns job details including signed download URL.
 *
 * @since Full Book Audio Feature v1.1
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import { extractAudioMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';

/**
 * GET handler - Fetch book audio history
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> }
) {
  try {
    const { bookId } = await params;

    // 1. Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Verify book exists and belongs to user. We also fetch `book_data`
    //    so the UI can pre-select the persisted voice + headerMode without
    //    a second round-trip.
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id, title, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    const bookAudioConfig = (book.book_data as Record<string, unknown> | null)?.bookAudio as
      | { voice?: string; headerMode?: 'with-section-headers' | 'title-only' }
      | undefined;

    // 3. Get most recent COMPLETED book-audio export job
    const { data: exports, error: exportsError } = await supabase
      .from('sys_jobs_export')
      .select(`
        id,
        status,
        file_url,
        file_size_bytes,
        processing_duration_ms,
        credits_deducted,
        cost_dollars,
        created_at,
        started_at,
        completed_at,
        expires_at,
        metadata
      `)
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .eq('export_type', 'book-audio')
      .is('section_id', null) // Full book audio has no section_id
      .eq('status', 'COMPLETED')
      .order('completed_at', { ascending: false })
      .limit(1);

    if (exportsError) {
      throw new Error(`Failed to fetch book audio history: ${exportsError.message}`);
    }

    const lastExport = exports && exports.length > 0 ? exports[0] as typeof exports[0] & { metadata: ExportJobMetadata | null } : null;

    // 4. Full-book audio is download-only in the UI (no in-browser player
    //    because files are too large for practical blob-download). We return
    //    the direct Google-Drive download URL (zero Railway egress). A
    //    `mediaRef` is surfaced for completeness / future use.
    const mediaRef = lastExport ? buildMediaRef(lastExport, 'book-audio') : null;
    const downloadUrl = lastExport ? buildDownloadUrl(lastExport) : null;

    // 5. Return results
    return NextResponse.json(
      {
        success: true,
        bookTitle: book.title,
        // Per-book persisted UI defaults for the voice picker + mode toggle.
        // Absent when the user has never run a book-audio export yet.
        bookAudio: bookAudioConfig
          ? {
              voice: bookAudioConfig.voice ?? null,
              headerMode: bookAudioConfig.headerMode ?? null,
            }
          : null,
        lastExport: lastExport
          ? {
              id: lastExport.id,
              status: lastExport.status,
              /**
               * Direct Google-Drive download URL. Named `fileUrl` for historical
               * consistency with `BookAudioExportJob.fileUrl`; `downloadUrl` is
               * the semantic alias. Both hold the same value — a post-re02
               * zero-egress link for Save-As / "open in audio app".
               */
              fileUrl: downloadUrl,
              mediaRef,
              downloadUrl,
              fileSizeBytes: lastExport.file_size_bytes,
              processingDurationMs: lastExport.processing_duration_ms,
              audioDurationMs: extractAudioMetadata(lastExport.metadata)?.audio_duration_ms ?? extractAudioMetadata(lastExport.metadata)?.duration_ms ?? null,
              audioFormat: extractAudioMetadata(lastExport.metadata)?.format ?? null,
              ttsModel: extractAudioMetadata(lastExport.metadata)?.tts_model ?? null,
              ttsVoice: extractAudioMetadata(lastExport.metadata)?.tts_voice ?? null,
              headerMode: extractAudioMetadata(lastExport.metadata)?.header_mode ?? null,
              characterCount: extractAudioMetadata(lastExport.metadata)?.character_count ?? null,
              creditsDeducted: lastExport.credits_deducted,
              costDollars: lastExport.cost_dollars,
              createdAt: lastExport.created_at,
              startedAt: lastExport.started_at,
              completedAt: lastExport.completed_at,
              expiresAt: lastExport.expires_at,
            }
          : null,
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error', { context: 'BookAudioHistory', error: errorMessage });
    return errors.internal();
  }
}
