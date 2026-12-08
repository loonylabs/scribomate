/**
 * GET /api/images/history-batch
 *
 * Returns all moment images for a book, grouped by momentId.
 * Used by the Timeline ImagePickerModal to show base images + variants.
 *
 * Query params:
 * - bookId: UUID of the book
 *
 * Response:
 * - moments: Record<momentId, HistoryImage[]>
 *
 * @since Image Variant Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminClient } from '@/lib/supabase/admin';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';
import { resolveImageFromMetadata } from '@/lib/services/exports/signedUrlHelper';
import type { HistoryImage } from '@/lib/services/exports/imageHistory.types';

// =============================================================================
// Request Validation
// =============================================================================

const batchHistoryQuerySchema = z.object({
  bookId: uuidSchema,
  /** When true, only return images with no moment_id (unassigned / free images) */
  unassigned: z.enum(['true', 'false']).optional(),
});

// =============================================================================
// Response Types
// =============================================================================

interface BatchHistoryResponse {
  moments: Record<string, HistoryImage[]>;
  bookId: string;
}

// =============================================================================
// API Handler
// =============================================================================

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireAuthWithClient();

    const { searchParams } = new URL(request.url);
    const queryResult = batchHistoryQuerySchema.safeParse({
      bookId: searchParams.get('bookId'),
      unassigned: searchParams.get('unassigned') || undefined,
    });

    if (!queryResult.success) {
      const firstIssue = queryResult.error.issues[0];
      return errors.validation(firstIssue?.message || 'Invalid query parameters');
    }

    const { bookId, unassigned } = queryResult.data;
    const onlyUnassigned = unassigned === 'true';

    const adminClient = getAdminClient();

    // Query ALL completed moment image jobs for this book (both regular and variants)
    const { data: jobs, error: jobsError } = await adminClient
      .from('sys_jobs_export')
      .select('id, file_url, created_at, metadata, section_id')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .in('export_type', ['section-image', 'section-image-variant', 'section-image-masking'])
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false });

    if (jobsError) {
      logger.error('[Image History Batch] Failed to fetch jobs', {
        context: 'api/images/history-batch',
        metadata: { error: jobsError.message, userId: user.id, bookId },
      });
      throw new Error(`Failed to fetch image history: ${jobsError.message}`);
    }

    // Group by moment_id (or by storage_path for unassigned) and generate download URLs
    const moments: Record<string, HistoryImage[]> = {};

    const typedJobs = (jobs || []) as Array<{
      id: string;
      file_url: string | null;
      created_at: string;
      section_id: string | null;
      metadata: { image?: Record<string, unknown>; storage?: Record<string, unknown> } | null;
    }>;

    await Promise.all(
      typedJobs.map(async (job) => {
        const imageMetadata = job.metadata?.image;
        if (!imageMetadata) return;

        const momentId = imageMetadata.moment_id as string | undefined;

        // Filter based on unassigned flag
        if (onlyUnassigned) {
          // Only include base images with no moment_id (variants are adopted automatically)
          if (momentId) return;
          if (imageMetadata.variant_of) return;
        } else {
          // Original behavior: skip images without moment_id
          if (!momentId) return;
        }

        const resolved = await resolveImageFromMetadata(
          job.metadata as Record<string, unknown> | null,
          'api/images/history-batch'
        );
        if (!resolved) return;
        const { url: signedUrl, storagePath } = resolved;

        const historyImage: HistoryImage = {
          id: job.id,
          signedUrl,
          storagePath,
          prompt: imageMetadata.prompt as string | undefined,
          model: imageMetadata.model as string | undefined,
          createdAt: job.created_at,
          isCurrent: false, // Batch endpoint doesn't track current — caller handles that
          variantOf: imageMetadata.variant_of as string | undefined,
          variantPrompt: imageMetadata.variant_prompt as string | undefined,
          sectionId: job.section_id || (imageMetadata.section_id as string | undefined),
        };

        // Group key: momentId when assigned, storagePath when unassigned
        const groupKey = momentId || storagePath || job.id;
        if (!moments[groupKey]) {
          moments[groupKey] = [];
        }
        moments[groupKey].push(historyImage);
      })
    );

    logger.info('[Image History Batch] Fetched batch history', {
      context: 'api/images/history-batch',
      metadata: {
        userId: user.id,
        bookId,
        momentCount: Object.keys(moments).length,
        totalImages: Object.values(moments).reduce((sum, imgs) => sum + imgs.length, 0),
      },
    });

    const response: BatchHistoryResponse = { moments, bookId };
    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'image-history-batch',
      apiPath: 'api/images/history-batch.GET',
    });
  }
}
