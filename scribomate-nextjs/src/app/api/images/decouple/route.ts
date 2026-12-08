/**
 * POST /api/images/decouple
 *
 * Removes moment_id references from sys_jobs_export records for a set of
 * moment IDs. This "frees" the images so they can be reassigned via the
 * adopt endpoint.
 *
 * Called before re-extracting moments for a section to decouple old
 * moment-image assignments.
 *
 * @since Moment Image Reuse Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';

// =============================================================================
// Request Validation
// =============================================================================

const decoupleSchema = z.object({
  bookId: uuidSchema,
  momentIds: z.array(z.string().min(1)).min(1),
});

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user } = await requireAuthWithClient();

    // 2. Parse & validate body
    const body = await request.json();
    const parseResult = decoupleSchema.safeParse(body);
    if (!parseResult.success) {
      return errors.validation(parseResult.error.issues[0]?.message || 'Invalid request body');
    }

    const { bookId, momentIds } = parseResult.data;

    // 3. Admin client needed — RLS blocks user updates on sys_jobs_export
    const adminClient = getAdminClient();

    // 4. Fetch all completed image jobs for this book
    const { data: allJobs, error: fetchError } = await adminClient
      .from('sys_jobs_export')
      .select('id, metadata')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .in('export_type', ['section-image', 'section-image-variant', 'section-image-masking'])
      .eq('status', 'COMPLETED');

    if (fetchError) {
      logger.error('[decouple] Failed to fetch jobs', {
        context: 'api/images/decouple',
        metadata: { error: fetchError.message, userId: user.id, bookId },
      });
      return errors.internal();
    }

    const typedJobs = (allJobs || []) as Array<{
      id: string;
      metadata: { image?: Record<string, unknown> } | null;
    }>;

    // 5. Find jobs whose moment_id matches any of the provided momentIds
    const momentIdSet = new Set(momentIds);
    const jobsToDecouple = typedJobs.filter((job) => {
      const momentId = job.metadata?.image?.moment_id as string | undefined;
      return momentId && momentIdSet.has(momentId);
    });

    // 6. Null out moment_id in metadata for each matching job
    let decoupled = 0;
    for (const job of jobsToDecouple) {
      const metadata = job.metadata as Record<string, any>;
      const updatedImage = { ...metadata.image };
      delete updatedImage.moment_id;

      const { error: updateError } = await adminClient
        .from('sys_jobs_export')
        .update({ metadata: { ...metadata, image: updatedImage } })
        .eq('id', job.id)
        .eq('user_id', user.id);

      if (updateError) {
        logger.warn('[decouple] Failed to update job', {
          context: 'api/images/decouple',
          metadata: { jobId: job.id, error: updateError.message },
        });
      } else {
        decoupled++;
      }
    }

    logger.info('[decouple] Moments decoupled', {
      context: 'api/images/decouple',
      metadata: {
        userId: user.id,
        bookId,
        momentIdsCount: momentIds.length,
        jobsFound: jobsToDecouple.length,
        decoupled,
      },
    });

    return NextResponse.json({ success: true, decoupled }, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'decouple-images',
      apiPath: 'api/images/decouple.POST',
    });
  }
}
