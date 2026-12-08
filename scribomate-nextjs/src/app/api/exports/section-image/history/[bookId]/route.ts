/**
 * GET /api/exports/section-image/history/{bookId}
 *
 * Returns image export status for all sections of a book.
 * For each section, returns:
 * - Whether image exists (last COMPLETED job)
 * - Download URL if image exists
 * - Active job status
 *
 * @since Image Export Feature v2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import { extractImageMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

/**
 * Moment image status (for multi-image sections)
 */
interface MomentImageStatus {
  momentId: string;
  hasImage: boolean;
  lastExport: {
    id: string;
    completedAt: string;
    expiresAt: string | null;
    fileSizeBytes: number | null;
    width: number | null;
    height: number | null;
    format: string | null;
    prompt: string | null;
    storagePath: string | null;
  } | null;
  /**
   * Typed MediaRef for the image. Consumers MUST render via
   * `<GDriveImage mediaRef={mediaRef}>` — this resolves to a blob URL
   * directly from Google Drive, bypassing Railway entirely.
   */
  mediaRef: MediaRef | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
}

/**
 * Section image status
 */
interface SectionImageStatus {
  sectionId: string;
  sectionName: string;
  hasImage: boolean;
  /** For legacy single-image sections (no momentId) */
  lastExport: {
    id: string;
    completedAt: string;
    expiresAt: string | null;
    fileSizeBytes: number | null;
    width: number | null;
    height: number | null;
    format: string | null;
    prompt: string | null;
    storagePath: string | null;
  } | null;
  /**
   * Typed MediaRef for the image. Consumers MUST render via
   * `<GDriveImage mediaRef={mediaRef}>` — this resolves to a blob URL
   * directly from Google Drive, bypassing Railway entirely.
   */
  mediaRef: MediaRef | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
  /** For multi-image sections with moments */
  moments?: MomentImageStatus[];
}

/**
 * GET handler - Fetch image export history for all sections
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
          sections: [],
          message: 'No sections found for this book',
        },
        { status: 200 }
      );
    }

    // 4. Fetch all image export jobs for this book (COMPLETED and active)
    const { data: imageJobs, error: jobsError } = (await supabase
      .from('sys_jobs_export')
      .select('id, section_id, status, completed_at, expires_at, file_size_bytes, file_url, metadata')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .eq('export_type', 'section-image')
      .order('completed_at', { ascending: false })) as {
      data:
        | {
            id: string;
            section_id: string;
            status: string;
            completed_at: string | null;
            expires_at: string | null;
            file_size_bytes: number | null;
            file_url: string | null;
            metadata: any;
          }[]
        | null;
      error: any;
    };

    if (jobsError) {
      throw new Error(`Failed to fetch image jobs: ${jobsError.message}`);
    }

    // 5. Build status for each section
    const sectionStatuses: SectionImageStatus[] = await Promise.all(
      sections.map(async (section) => {
        // Get all jobs for this section
        const sectionJobs = imageJobs?.filter((job) => job.section_id === section.id) || [];

        // Separate jobs by moment_id presence
        const legacyJobs = sectionJobs.filter((job) => {
          const meta = extractImageMetadata(job.metadata);
          return !meta?.moment_id;
        });
        const momentJobs = sectionJobs.filter((job) => {
          const meta = extractImageMetadata(job.metadata);
          return !!meta?.moment_id;
        });

        // --- Legacy single-image handling ---
        const completedLegacyJobs = legacyJobs.filter((job) => job.status === 'COMPLETED');
        const lastExport = completedLegacyJobs.length > 0 ? completedLegacyJobs[0] : null;

        const activeLegacyJobs = legacyJobs.filter(
          (job) => job.status === 'PENDING' || job.status === 'PROCESSING'
        );
        const activeJob = activeLegacyJobs.length > 0 ? activeLegacyJobs[0] : null;

        const imageMetadata = lastExport ? extractImageMetadata(lastExport.metadata) : null;

        // MediaRef → consumer renders via <GDriveImage> → blob URL, no Railway egress.
        const mediaRef = lastExport ? buildMediaRef(lastExport, 'section-image') : null;

        // --- Multi-image moments handling ---
        // Group moment jobs by moment_id
        const momentGroups = new Map<string, typeof momentJobs>();
        for (const job of momentJobs) {
          const meta = extractImageMetadata(job.metadata);
          const momentId = meta?.moment_id;
          if (momentId) {
            const existing = momentGroups.get(momentId) || [];
            existing.push(job);
            momentGroups.set(momentId, existing);
          }
        }

        // Build moment statuses
        const moments: MomentImageStatus[] = await Promise.all(
          Array.from(momentGroups.entries()).map(async ([momentId, jobs]) => {
            const completedMomentJobs = jobs.filter((j) => j.status === 'COMPLETED');
            const lastMomentExport = completedMomentJobs.length > 0 ? completedMomentJobs[0] : null;

            const activeMomentJobs = jobs.filter(
              (j) => j.status === 'PENDING' || j.status === 'PROCESSING'
            );
            const activeMomentJob = activeMomentJobs.length > 0 ? activeMomentJobs[0] : null;

            const momentMeta = lastMomentExport
              ? extractImageMetadata(lastMomentExport.metadata)
              : null;

            // MediaRef per moment image — same egress-free path as above.
            const momentMediaRef = lastMomentExport
              ? buildMediaRef(lastMomentExport, 'section-image')
              : null;

            return {
              momentId,
              hasImage: !!lastMomentExport,
              lastExport: lastMomentExport
                ? {
                    id: lastMomentExport.id,
                    completedAt: lastMomentExport.completed_at!,
                    expiresAt: lastMomentExport.expires_at,
                    fileSizeBytes: lastMomentExport.file_size_bytes,
                    width: momentMeta?.width ?? null,
                    height: momentMeta?.height ?? null,
                    format: momentMeta?.format ?? null,
                    prompt: momentMeta?.prompt ?? null,
                    storagePath: momentMeta?.storage_path ?? null,
                  }
                : null,
              mediaRef: momentMediaRef,
              activeJob: activeMomentJob
                ? {
                    id: activeMomentJob.id,
                    status: activeMomentJob.status as 'PENDING' | 'PROCESSING',
                  }
                : null,
            };
          })
        );

        return {
          sectionId: section.id,
          sectionName: section.name || 'Untitled Section',
          hasImage: !!lastExport || moments.some((m) => m.hasImage),
          lastExport: lastExport
            ? {
                id: lastExport.id,
                completedAt: lastExport.completed_at!,
                expiresAt: lastExport.expires_at,
                fileSizeBytes: lastExport.file_size_bytes,
                width: imageMetadata?.width ?? null,
                height: imageMetadata?.height ?? null,
                format: imageMetadata?.format ?? null,
                prompt: imageMetadata?.prompt ?? null,
                storagePath: imageMetadata?.storage_path ?? null,
              }
            : null,
          mediaRef,
          activeJob: activeJob
            ? {
                id: activeJob.id,
                status: activeJob.status as 'PENDING' | 'PROCESSING',
              }
            : null,
          // Only include moments if there are any
          ...(moments.length > 0 && { moments }),
        };
      })
    );

    // 7. Calculate summary statistics
    const totalMoments = sectionStatuses.reduce(
      (acc, s) => acc + (s.moments?.length || 0),
      0
    );
    const momentsWithImages = sectionStatuses.reduce(
      (acc, s) => acc + (s.moments?.filter((m) => m.hasImage).length || 0),
      0
    );
    const momentsProcessing = sectionStatuses.reduce(
      (acc, s) => acc + (s.moments?.filter((m) => m.activeJob !== null).length || 0),
      0
    );

    // 8. Return results
    return NextResponse.json(
      {
        success: true,
        bookId,
        sections: sectionStatuses,
        summary: {
          totalSections: sectionStatuses.length,
          sectionsWithImages: sectionStatuses.filter((s) => s.hasImage).length,
          sectionsProcessing: sectionStatuses.filter((s) => s.activeJob !== null).length,
          // Multi-image moment statistics
          totalMoments,
          momentsWithImages,
          momentsProcessing,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error', { context: 'ImageExportsHistory', error: errorMessage });
    return errors.internal();
  }
}
