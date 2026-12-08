/**
 * GET /api/exports/moment-video/history/{bookId}
 *
 * Returns video export status for all moments of a book.
 * For each moment, returns:
 * - Whether video exists (last COMPLETED job)
 * - Download URL if video exists
 * - Active job status
 *
 * @since TTV Integration v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import { extractVideoMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

/**
 * Moment video status
 */
interface MomentVideoStatus {
  momentId: string;
  sectionId: string;
  hasVideo: boolean;
  lastExport: {
    id: string;
    completedAt: string;
    expiresAt: string | null;
    fileSizeBytes: number | null;
    durationSeconds: number | null;
    format: string | null;
    aspectRatio: string | null;
    model: string | null;
    prompt: string | null;
    storagePath: string | null;
    hasAudio: boolean | null;
  } | null;
  /**
   * Typed media reference. Consumers render via `<GDriveVideo mediaRef={...}>`
   * (or feed it to `useGDriveMediaBatch` for the Remotion Player). No
   * Railway egress.
   */
  mediaRef: MediaRef | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
}

/**
 * Section video status (grouping by section)
 */
interface SectionVideoStatus {
  sectionId: string;
  sectionName: string;
  moments: MomentVideoStatus[];
  completedCount: number;
  processingCount: number;
}

/**
 * GET handler - Fetch video export history for all moments
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> }
) {
  try {
    // Await params (Next.js 15+ requirement)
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

    // 2. Verify book exists and belongs to user
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    // 3. Fetch all sections for the book
    const { data: sectionsData, error: sectionsError } = await supabase
      .from('cnt_book_sections')
      .select('id, name')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    const sections = sectionsData as {
      id: string;
      name: string;
    }[] | null;

    if (sectionsError) {
      throw new Error(`Failed to fetch sections: ${sectionsError.message}`);
    }

    if (!sections || sections.length === 0) {
      return NextResponse.json(
        {
          success: true,
          data: {
            jobs: [],
            sections: [],
            summary: {
              total: 0,
              pending: 0,
              processing: 0,
              completed: 0,
              error: 0,
            },
          },
          message: 'No sections found for this book',
        },
        { status: 200 }
      );
    }

    // 4. Fetch all video export jobs for this book
    const { data: videoJobs, error: jobsError } = (await supabase
      .from('sys_jobs_export')
      .select('id, section_id, status, completed_at, expires_at, file_size_bytes, file_url, error_message, metadata, created_at')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .eq('export_type', 'moment-video')
      .order('created_at', { ascending: false })) as {
      data:
        | {
            id: string;
            section_id: string;
            status: string;
            completed_at: string | null;
            expires_at: string | null;
            file_size_bytes: number | null;
            file_url: string | null;
            error_message: string | null;
            metadata: any;
            created_at: string;
          }[]
        | null;
      error: any;
    };

    if (jobsError) {
      throw new Error(`Failed to fetch video jobs: ${jobsError.message}`);
    }

    // 5. Group jobs by moment_id
    const momentJobsMap = new Map<string, NonNullable<typeof videoJobs>>();
    for (const job of videoJobs || []) {
      const meta = extractVideoMetadata(job.metadata);
      const momentId = meta?.moment_id;
      if (momentId) {
        const existing = momentJobsMap.get(momentId) || [];
        existing.push(job);
        momentJobsMap.set(momentId, existing);
      }
    }

    // 7. Build moment statuses
    const allMomentStatuses: MomentVideoStatus[] = await Promise.all(
      Array.from(momentJobsMap.entries()).map(async ([momentId, jobs]) => {
        const completedJobs = jobs.filter((j) => j.status === 'COMPLETED');
        const lastExport = completedJobs.length > 0 ? completedJobs[0] : null;

        const activeJobs = jobs.filter(
          (j) => j.status === 'PENDING' || j.status === 'PROCESSING'
        );
        const activeJob = activeJobs.length > 0 ? activeJobs[0] : null;

        const videoMeta = lastExport ? extractVideoMetadata(lastExport.metadata) : null;
        const sectionId = videoMeta?.section_id || lastExport?.section_id || jobs[0]?.section_id || '';

        // MediaRef → consumer resolves to a blob URL via the shared cache.
        const mediaRef = lastExport ? buildMediaRef(lastExport, 'moment-video') : null;

        return {
          momentId,
          sectionId,
          hasVideo: !!lastExport,
          lastExport: lastExport
            ? {
                id: lastExport.id,
                completedAt: lastExport.completed_at!,
                expiresAt: lastExport.expires_at,
                fileSizeBytes: lastExport.file_size_bytes,
                durationSeconds: videoMeta?.duration_seconds ?? null,
                format: videoMeta?.format ?? null,
                aspectRatio: videoMeta?.aspect_ratio ?? null,
                model: videoMeta?.model ?? null,
                prompt: videoMeta?.prompt ?? null,
                storagePath: videoMeta?.storage_path ?? null,
                hasAudio: videoMeta?.has_audio ?? null,
              }
            : null,
          mediaRef,
          activeJob: activeJob
            ? {
                id: activeJob.id,
                status: activeJob.status as 'PENDING' | 'PROCESSING',
              }
            : null,
        };
      })
    );

    // 8. Group by section for UI convenience
    const sectionStatuses: SectionVideoStatus[] = sections.map((section) => {
      const sectionMoments = allMomentStatuses.filter((m) => m.sectionId === section.id);
      return {
        sectionId: section.id,
        sectionName: section.name || 'Untitled Section',
        moments: sectionMoments,
        completedCount: sectionMoments.filter((m) => m.hasVideo).length,
        processingCount: sectionMoments.filter((m) => m.activeJob !== null).length,
      };
    });

    // 9. Calculate summary statistics
    const totalJobs = videoJobs?.length || 0;
    const pendingJobs = videoJobs?.filter((j) => j.status === 'PENDING').length || 0;
    const processingJobs = videoJobs?.filter((j) => j.status === 'PROCESSING').length || 0;
    const completedJobs = videoJobs?.filter((j) => j.status === 'COMPLETED').length || 0;
    const errorJobs = videoJobs?.filter((j) => j.status === 'ERROR').length || 0;

    // 10. Return results
    return NextResponse.json(
      {
        success: true,
        data: {
          jobs: await Promise.all(
            (videoJobs || []).map(async (job) => {
              const meta = extractVideoMetadata(job.metadata);
              return {
                jobId: job.id,
                sectionId: job.section_id,
                momentId: meta?.moment_id || null,
                status: job.status as 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR',
                durationSeconds: meta?.duration_seconds || null,
                prompt: meta?.prompt || null,
                model: meta?.model || null,
                storagePath: meta?.storage_path || null,
                mediaRef: buildMediaRef(job, 'moment-video'),
                error: job.error_message || null,
                createdAt: job.created_at,
                completedAt: job.completed_at,
              };
            })
          ),
          sections: sectionStatuses,
          summary: {
            total: totalJobs,
            pending: pendingJobs,
            processing: processingJobs,
            completed: completedJobs,
            error: errorJobs,
            totalMoments: allMomentStatuses.length,
            momentsWithVideos: allMomentStatuses.filter((m) => m.hasVideo).length,
          },
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error', { context: 'VideoExportsHistory', error: errorMessage });
    return errors.internal();
  }
}
