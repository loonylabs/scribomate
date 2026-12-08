/**
 * GET /api/exports/{jobId}
 *
 * Retrieves export job status.
 * Used for polling or recovery scenarios (Realtime is preferred).
 *
 * @since PDF Export Feature v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import { extractAudioMetadata, extractImageMetadata, extractThumbnailMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';
import type { ExportType } from '@/lib/config/exports.config';
import { getAdminClient } from '@/lib/supabase/admin';

/** Export Job row type (workaround for database.types.ts sync) */
interface ExportJobRow {
  id: string;
  user_id: string;
  book_id: string;
  section_id: string | null;
  export_type: 'pdf' | 'section-audio' | 'book-audio' | 'section-image' | 'character-image' | 'moment-video' | 'story-video' | 'thumbnail';
  status: string;
  file_url: string | null;
  file_size_bytes: number | null;
  processing_duration_ms: number | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  expires_at: string | null;
  // Type-specific metadata (JSONB)
  metadata: any;
  // Quota fields (migration 017)
  credits_deducted: number | null;
  cost_dollars: number | null;
}

/**
 * GET handler - Fetch job status
 *
 * @param request - Next.js request
 * @param params - Route params { jobId: string }
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    // Await params (Next.js 15+ requirement)
    const { jobId } = await params;

    // 1. Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Validate jobId format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(jobId)) {
      return errors.validation('Invalid job ID format');
    }

    // EGRESS OPTIMIZATION: Select only needed columns instead of *
    const EXPORT_JOB_COLUMNS = `
      id, user_id, book_id, section_id, export_type, status,
      file_url, file_size_bytes, processing_duration_ms, error_message,
      created_at, started_at, completed_at, expires_at,
      metadata, credits_deducted, cost_dollars
    `;

    // 3. Fetch job from database
    // RLS policy will automatically filter by user_id
    const { data: job, error: jobError } = (await supabase
      .from('sys_jobs_export')
      .select(EXPORT_JOB_COLUMNS)
      .eq('id', jobId)
      .single()) as { data: ExportJobRow | null; error: any };

    if (jobError || !job) {
      return errors.notFound('Export job');
    }

    // 4. Build quotaInfo for completed jobs with credits
    let quotaInfo: { creditsUsed: number; creditsRemaining: number; costInDollars: number } | undefined;
    if (job.status === 'COMPLETED' && job.credits_deducted && job.credits_deducted > 0) {
      try {
        const adminClient = getAdminClient();
        const { data: quotaData } = await adminClient.rpc(
          'get_current_quota', { p_user_id: user.id }
        );
        const quotaRow = Array.isArray(quotaData) && quotaData.length > 0
          ? quotaData[0] as { credits_remaining: number }
          : null;

        quotaInfo = {
          creditsUsed: job.credits_deducted,
          creditsRemaining: quotaRow?.credits_remaining ?? 0,
          costInDollars: Number(job.cost_dollars ?? 0),
        };
      } catch (quotaError) {
        logger.warn('Failed to compute quotaInfo for export job', {
          context: 'Exports',
          metadata: { jobId, error: quotaError instanceof Error ? quotaError.message : String(quotaError) },
        });
      }
    }

    // 5. Return job details. We surface BOTH a typed `mediaRef` (for
    //    `<GDriveImage>` / `<GDriveAudio>` / `<GDriveVideo>` rendering) and
    //    a `downloadUrl` (direct Google-Drive Save-As link for downloads).
    //    `fileUrl` is kept as an alias for the download URL — many polling
    //    consumers still read it, but it now carries a zero-egress URL.
    const jobForRefs = { metadata: job.metadata };
    const mediaRef = buildMediaRef(jobForRefs, job.export_type as ExportType);
    const downloadUrl = buildDownloadUrl(jobForRefs);
    const fileUrl = downloadUrl;

    return NextResponse.json(
      {
        success: true,
        job: {
          id: job.id,
          bookId: job.book_id,
          userId: job.user_id,
          sectionId: job.section_id,
          exportType: job.export_type,
          status: job.status,
          fileUrl,
          mediaRef,
          downloadUrl,
          fileSizeBytes: job.file_size_bytes,
          processingDurationMs: job.processing_duration_ms,
          errorMessage: job.error_message,
          createdAt: job.created_at,
          completedAt: job.completed_at,
          startedAt: job.started_at,
          expiresAt: job.expires_at,
          // Raw metadata for client-side extraction
          metadata: job.metadata,
          // Audio-specific fields (from metadata)
          audioDurationMs: extractAudioMetadata(job.metadata)?.audio_duration_ms ?? extractAudioMetadata(job.metadata)?.duration_ms ?? null,
          audioFormat: extractAudioMetadata(job.metadata)?.format ?? null,
          ttsModel: extractAudioMetadata(job.metadata)?.tts_model ?? null,
          ttsVoice: extractAudioMetadata(job.metadata)?.tts_voice ?? null,
          characterCount: extractAudioMetadata(job.metadata)?.character_count ?? null,
          // Image-specific fields (from metadata)
          imageStoragePath: extractImageMetadata(job.metadata)?.storage_path ?? null,
          imagePrompt: extractImageMetadata(job.metadata)?.prompt ?? null,
          imageModel: extractImageMetadata(job.metadata)?.model ?? null,
          // Thumbnail-specific fields (from metadata)
          thumbnailPrompt: extractThumbnailMetadata(job.metadata)?.prompt ?? null,
          thumbnailConcept: extractThumbnailMetadata(job.metadata)?.thumbnail_concept ?? null,
          thumbnailAspectRatio: extractThumbnailMetadata(job.metadata)?.aspect_ratio ?? null,
          thumbnailLlmModel: extractThumbnailMetadata(job.metadata)?.llm_model ?? null,
          thumbnailTtiModel: extractThumbnailMetadata(job.metadata)?.tti_model ?? null,
          // Quota fields
          creditsDeducted: job.credits_deducted,
          costDollars: job.cost_dollars,
          ...(quotaInfo && { quotaInfo }),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Get job status error', { context: 'Exports', error: errorMessage });
    return errors.internal();
  }
}
