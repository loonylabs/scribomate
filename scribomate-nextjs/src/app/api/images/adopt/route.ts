/**
 * POST /api/images/adopt
 *
 * Assigns an unassigned (free) image to a new moment by updating the
 * sys_jobs_export records in-place. Updates both the base image job
 * and all its variant jobs.
 *
 * Used when moments are re-extracted and the user picks an existing
 * image from the BookImagePickerModal.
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

const adoptImageSchema = z.object({
  bookId: uuidSchema,
  targetMomentId: z.string().min(1),
  targetSectionId: uuidSchema,
  sourceStoragePath: z.string().min(1),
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
    const parseResult = adoptImageSchema.safeParse(body);
    if (!parseResult.success) {
      return errors.validation(parseResult.error.issues[0]?.message || 'Invalid request body');
    }

    const { bookId, targetMomentId, targetSectionId, sourceStoragePath } = parseResult.data;

    // 3. Admin client needed — RLS blocks user updates on sys_jobs_export
    const adminClient = getAdminClient();

    // 4. Find the base job by storage_path
    const { data: allJobs, error: fetchError } = await adminClient
      .from('sys_jobs_export')
      .select('id, metadata')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .in('export_type', ['section-image', 'section-image-variant', 'section-image-masking'])
      .eq('status', 'COMPLETED');

    if (fetchError) {
      logger.error('[adopt] Failed to fetch jobs', {
        context: 'api/images/adopt',
        metadata: { error: fetchError.message, userId: user.id, bookId },
      });
      return errors.internal();
    }

    const typedJobs = (allJobs || []) as Array<{
      id: string;
      metadata: { image?: Record<string, unknown> } | null;
    }>;

    // Find base job matching sourceStoragePath
    const baseJob = typedJobs.find((job) => {
      const storagePath = job.metadata?.image?.storage_path as string | undefined;
      return storagePath === sourceStoragePath;
    });

    if (!baseJob) {
      return errors.notFound('Base image job');
    }

    // Find variant jobs (variant_of === sourceStoragePath)
    const variantJobs = typedJobs.filter((job) => {
      const variantOf = job.metadata?.image?.variant_of as string | undefined;
      return variantOf === sourceStoragePath;
    });

    // 5. Update base job: set moment_id and section_id
    const baseMetadata = baseJob.metadata as Record<string, any>;
    const updatedBaseImage = { ...baseMetadata.image, moment_id: targetMomentId, section_id: targetSectionId };
    const { error: updateBaseError } = await adminClient
      .from('sys_jobs_export')
      .update({
        section_id: targetSectionId,
        metadata: { ...baseMetadata, image: updatedBaseImage },
      })
      .eq('id', baseJob.id)
      .eq('user_id', user.id);

    if (updateBaseError) {
      logger.error('[adopt] Failed to update base job', {
        context: 'api/images/adopt',
        metadata: { jobId: baseJob.id, error: updateBaseError.message },
      });
      return errors.internal();
    }

    // 6. Update variant jobs
    let variantsUpdated = 0;
    for (const variantJob of variantJobs) {
      const variantMetadata = variantJob.metadata as Record<string, any>;
      const updatedVariantImage = { ...variantMetadata.image, moment_id: targetMomentId, section_id: targetSectionId };
      const { error: updateVariantError } = await adminClient
        .from('sys_jobs_export')
        .update({
          section_id: targetSectionId,
          metadata: { ...variantMetadata, image: updatedVariantImage },
        })
        .eq('id', variantJob.id)
        .eq('user_id', user.id);

      if (updateVariantError) {
        logger.warn('[adopt] Failed to update variant job', {
          context: 'api/images/adopt',
          metadata: { jobId: variantJob.id, error: updateVariantError.message },
        });
      } else {
        variantsUpdated++;
      }
    }

    logger.info('[adopt] Image adopted successfully', {
      context: 'api/images/adopt',
      metadata: {
        userId: user.id,
        bookId,
        targetMomentId,
        targetSectionId,
        sourceStoragePath,
        baseJobId: baseJob.id,
        variantsUpdated,
      },
    });

    return NextResponse.json({ success: true, baseJobId: baseJob.id, variantsUpdated }, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'adopt-image',
      apiPath: 'api/images/adopt.POST',
    });
  }
}
