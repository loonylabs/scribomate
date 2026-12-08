/**
 * PATCH /api/media/rename
 *
 * Renames a user-uploaded media file (audio or video).
 * Updates the `name` field inside the JSONB metadata of `sys_jobs_export`.
 *
 * Supports export_type: 'user-audio' | 'user-video'.
 * Maps to metadata key: userAudio.name | userVideo.name.
 *
 * @since Rename Uploads Feature v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { renameMediaSchema } from '@/lib/api/schemas/media.schemas';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';

const EXPORT_TYPE_TO_METADATA_KEY: Record<string, string> = {
  'user-audio': 'userAudio',
  'user-video': 'userVideo',
};

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireAuthWithClient();

    const body = await request.json();
    const parseResult = renameMediaSchema.safeParse(body);
    if (!parseResult.success) {
      return errors.validation(parseResult.error.issues[0]?.message || 'Invalid request body');
    }

    const { jobId, name } = parseResult.data;
    const adminClient = getAdminClient();

    // Fetch job and verify ownership
    const { data: job, error: fetchError } = await adminClient
      .from('sys_jobs_export')
      .select('id, export_type, metadata, user_id')
      .eq('id', jobId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !job) {
      return errors.notFound('Media file');
    }

    // Verify it's a user upload type
    const metadataKey = EXPORT_TYPE_TO_METADATA_KEY[job.export_type];
    if (!metadataKey) {
      return errors.validation('Only user-uploaded audio and video files can be renamed');
    }

    // Check if soft-deleted
    const metadata = job.metadata as Record<string, any> | null;
    if (metadata?.deleted) {
      return errors.validation('Cannot rename a deleted file');
    }

    // Update the name in metadata
    const updatedMetadata = {
      ...(metadata || {}),
      [metadataKey]: {
        ...((metadata?.[metadataKey] as Record<string, any>) || {}),
        name,
      },
    };

    const { error: updateError } = await adminClient
      .from('sys_jobs_export')
      .update({ metadata: updatedMetadata })
      .eq('id', jobId)
      .eq('user_id', user.id);

    if (updateError) {
      logger.error('[rename-media] Failed to update metadata', {
        context: 'api/media/rename',
        metadata: { jobId, error: updateError.message },
      });
      return errors.internal('Failed to rename media file');
    }

    logger.info('[rename-media] Media file renamed', {
      context: 'api/media/rename',
      metadata: { jobId, userId: user.id, exportType: job.export_type, newName: name },
    });

    return NextResponse.json({ success: true, name }, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'rename-media',
      apiPath: 'api/media/rename.PATCH',
    });
  }
}
