/**
 * GET /api/exports/history/{bookId}
 *
 * Checks export history for a book and whether content has changed since last export.
 *
 * Returns:
 * - lastExport: Most recent COMPLETED export job (if exists)
 * - contentChanged: Whether ANY section was modified after last export
 *
 * @since PDF Export Feature v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';

/**
 * GET handler - Fetch export history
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

    // 3. Get most recent COMPLETED PDF export job
    const { data: exports, error: exportsError } = await supabase
      .from('sys_jobs_export')
      .select('id, completed_at, status, file_url, metadata')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .eq('export_type', 'pdf')
      .eq('status', 'COMPLETED')
      .order('completed_at', { ascending: false })
      .limit(1);

    if (exportsError) {
      throw new Error(`Failed to fetch export history: ${exportsError.message}`);
    }

    const lastExport = (exports && exports.length > 0 ? exports[0] : null) as { id: string; completed_at: string | null; file_url: string | null; metadata: any } | null;

    // 4. Check if content changed since last export
    let contentChanged = true; // Default: assume changed if no previous export
    let downloadUrl: string | null = null;

    if (lastExport && lastExport.completed_at) {
      // Query sections with content changed after last export
      // Uses content_updated_at which only updates when exportable content (draft/rewrite) changes
      // This prevents false "outdated" when only metadata (summary, currentStep) changes
      const { data: changedSections, error: sectionsError } = await supabase
        .from('cnt_book_sections')
        .select('id')
        .eq('book_id', bookId)
        .gt('content_updated_at', lastExport.completed_at)
        .limit(1); // Only need to know if ANY changed

      if (sectionsError) {
        throw new Error(`Failed to check section changes: ${sectionsError.message}`);
      }

      // Content changed if any sections had content updates after export
      contentChanged = changedSections && changedSections.length > 0;

      // PDF/EPUB → direct Google-Drive download URL (zero Railway egress).
      downloadUrl = buildDownloadUrl(lastExport);
    }

    // PDF preview is a typed MediaRef — UI renders via `<GDriveImage mediaRef={...}>`
    // (or any other component that consumes a typed reference).
    const viewMediaRef = lastExport ? buildMediaRef(lastExport, 'pdf') : null;

    // 5. Return results
    return NextResponse.json(
      {
        success: true,
        lastExport: lastExport
          ? {
              id: lastExport.id,
              completed_at: lastExport.completed_at,
            }
          : null,
        contentChanged,
        downloadUrl,
        viewMediaRef,
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error', { context: 'ExportsHistory', error: errorMessage });
    return errors.internal();
  }
}
