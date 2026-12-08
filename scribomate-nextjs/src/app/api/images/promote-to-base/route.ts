/**
 * POST /api/images/promote-to-base
 *
 * Two modes for promoting a variant image:
 *
 * - **promote** (default): Removes `variant_of`/`variant_prompt` from the variant.
 *   It becomes an independent base image group. The old base is unaffected.
 *
 * - **swap**: Swaps roles — the variant becomes the base and the old base becomes
 *   a variant of the new base. The group stays together (other variants trace through
 *   the chain automatically via `findBaseImage`).
 *
 * @since Variant Base Image Selection
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';

// =============================================================================
// Request Validation
// =============================================================================

const promoteToBaseSchema = z.object({
  jobId: uuidSchema,
  mode: z.enum(['promote', 'swap']).default('promote'),
  /** Required for swap mode — the job ID of the current base image to demote */
  baseJobId: z.string().uuid().optional(),
});

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user, supabase } = await requireAuthWithClient();

    // 2. Parse & validate body
    const body = await request.json();
    const parseResult = promoteToBaseSchema.safeParse(body);
    if (!parseResult.success) {
      return errors.validation(parseResult.error.issues[0]?.message || 'Invalid request body');
    }

    const { jobId, mode, baseJobId } = parseResult.data;

    if (mode === 'swap' && !baseJobId) {
      return errors.validation('baseJobId is required for swap mode');
    }

    // 3. Fetch variant job (RLS ensures user can only access own jobs)
    const { data: variantJob, error: fetchError } = await supabase
      .from('sys_jobs_export')
      .select('id, metadata, status, file_url, created_at, completed_at')
      .eq('id', jobId)
      .single();

    if (fetchError || !variantJob) {
      return errors.notFound('Export job');
    }

    if (variantJob.status !== 'COMPLETED') {
      return errors.validation('Only completed jobs can be promoted');
    }

    const variantMetadata = variantJob.metadata as Record<string, any> | null;
    if (!variantMetadata?.image?.variant_of) {
      return errors.validation('This image is already a base image');
    }

    // Admin client needed — RLS policy `sys_jobs_export_update_system_only` blocks user updates
    const adminClient = getAdminClient();
    const variantStoragePath = variantMetadata.image.storage_path || '';

    // 4. Remove variant_of and variant_prompt from the variant
    const updatedVariantImage = { ...variantMetadata.image };
    delete updatedVariantImage.variant_of;
    delete updatedVariantImage.variant_prompt;

    const { error: updateVariantError } = await adminClient
      .from('sys_jobs_export')
      .update({ metadata: { ...variantMetadata, image: updatedVariantImage } })
      .eq('id', jobId)
      .eq('user_id', user.id);

    if (updateVariantError) {
      logger.error('[promote-to-base] Failed to update variant metadata', {
        context: 'Images',
        metadata: { jobId, error: updateVariantError.message },
      });
      return errors.internal();
    }

    // 5. Swap mode: demote the old base to a variant of the new base
    if (mode === 'swap' && baseJobId) {
      const { data: baseJob, error: baseFetchError } = await supabase
        .from('sys_jobs_export')
        .select('id, metadata')
        .eq('id', baseJobId)
        .single();

      if (baseFetchError || !baseJob) {
        logger.error('[promote-to-base] Base job not found for swap', {
          context: 'Images',
          metadata: { baseJobId },
        });
        return errors.notFound('Base export job');
      }

      const baseMetadata = baseJob.metadata as Record<string, any> | null;
      const updatedBaseImage = { ...(baseMetadata?.image || {}) };
      updatedBaseImage.variant_of = variantStoragePath;
      updatedBaseImage.variant_prompt = 'Demoted from base (swap)';

      const { error: updateBaseError } = await adminClient
        .from('sys_jobs_export')
        .update({ metadata: { ...baseMetadata, image: updatedBaseImage } })
        .eq('id', baseJobId)
        .eq('user_id', user.id);

      if (updateBaseError) {
        logger.error('[promote-to-base] Failed to demote base', {
          context: 'Images',
          metadata: { baseJobId, error: updateBaseError.message },
        });
        return errors.internal();
      }

      logger.info('[promote-to-base] Swap completed', {
        context: 'Images',
        metadata: { promotedJobId: jobId, demotedJobId: baseJobId, storagePath: variantStoragePath },
      });
    } else {
      logger.info('[promote-to-base] Variant promoted to base', {
        context: 'Images',
        metadata: { jobId, storagePath: variantStoragePath },
      });
    }

    // 6. Return the image data so the caller can set it as current.
    //    `imageUrl` carries the bare GDrive `fileId` — `<GDriveImage>`
    //    wraps it via `mediaRefFromProxyUrl` and resolves to a blob URL.
    const promotedRef = buildMediaRef(variantJob, 'character-image-variant');
    const imageUrl = promotedRef?.fileId ?? '';
    return NextResponse.json(
      {
        success: true,
        image: {
          storagePath: variantStoragePath,
          imageUrl,
          prompt: variantMetadata.image.prompt || '',
          generatedAt: variantJob.completed_at || variantJob.created_at || new Date().toISOString(),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'promote-to-base',
      apiPath: 'api/images/promote-to-base.POST',
    });
  }
}
