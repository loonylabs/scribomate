/**
 * Admin Audio Asset Detail API
 *
 * PATCH  /api/admin/audio-assets/[id] - Update metadata
 * DELETE /api/admin/audio-assets/[id] - Delete asset (bucket file + job record)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { logger } from '@/lib/logging';
import { updateAudioAssetSchema } from '@/lib/api/schemas/audio-assets.schemas';
import { createExportServiceClient } from '@/lib/services/exports/ExportJobOrchestrator';
import { isAudioAssetMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import type { Json } from '@/lib/supabase/database.types';

const CONTEXT = 'api/admin/audio-assets/[id]';

type RouteParams = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/audio-assets/[id]
 * Update audio asset metadata (displayName, category, tags, durationSeconds).
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  const { id } = await params;

  try {
    const body = await request.json();
    const parsed = updateAudioAssetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updates = parsed.data;
    const serviceClient = createExportServiceClient();

    // Fetch current job
    const { data: job, error: fetchError } = await serviceClient
      .from('sys_jobs_export')
      .select('id, metadata, export_type')
      .eq('id', id)
      .in('export_type', ['audio-asset-sfx', 'audio-asset-music'])
      .single();

    if (fetchError || !job) {
      return NextResponse.json({ error: 'Audio asset not found' }, { status: 404 });
    }

    const metadata = job.metadata as Record<string, any> | null;
    if (!metadata || !isAudioAssetMetadata(metadata as any)) {
      return NextResponse.json({ error: 'Invalid asset metadata' }, { status: 500 });
    }

    // Merge updates into audioAsset metadata
    const updatedAudioAsset = { ...metadata.audioAsset };
    if (updates.displayName !== undefined) updatedAudioAsset.displayName = updates.displayName;
    if (updates.category !== undefined) updatedAudioAsset.category = updates.category;
    if (updates.tags !== undefined) updatedAudioAsset.tags = updates.tags;
    if (updates.durationSeconds !== undefined) updatedAudioAsset.durationSeconds = updates.durationSeconds;

    const updatedMetadata = { ...metadata, audioAsset: updatedAudioAsset };

    const { error: updateError } = await serviceClient
      .from('sys_jobs_export')
      .update({ metadata: updatedMetadata as unknown as Json })
      .eq('id', id);

    if (updateError) {
      logger.error(`[${CONTEXT}] Failed to update metadata`, {
        context: CONTEXT,
        error: updateError.message,
        metadata: { jobId: id },
      });
      return NextResponse.json({ error: 'Failed to update asset' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Asset updated' });
  } catch (error) {
    logger.error(`[${CONTEXT}] Unexpected error`, {
      context: CONTEXT,
      error: error instanceof Error ? error.message : 'Unknown',
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/audio-assets/[id]
 * Delete audio asset: removes file from bucket + deletes job record.
 */
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  const { id } = await params;

  try {
    const serviceClient = createExportServiceClient();

    // Fetch job to get storage path and bucket
    const { data: job, error: fetchError } = await serviceClient
      .from('sys_jobs_export')
      .select('id, export_type, metadata')
      .eq('id', id)
      .in('export_type', ['audio-asset-sfx', 'audio-asset-music'])
      .single();

    if (fetchError || !job) {
      return NextResponse.json({ error: 'Audio asset not found' }, { status: 404 });
    }

    const metadata = job.metadata as Record<string, any> | null;
    const storagePath = metadata?.audioAsset?.storagePath;
    const bucketName = job.export_type === 'audio-asset-sfx'
      ? 'sound-effects'
      : 'background-music';

    // Delete file from bucket (if path exists)
    if (storagePath) {
      const { error: deleteFileError } = await serviceClient.storage
        .from(bucketName)
        .remove([storagePath]);

      if (deleteFileError) {
        logger.warn(`[${CONTEXT}] Failed to delete file from bucket (continuing)`, {
          context: CONTEXT,
          error: deleteFileError.message,
          metadata: { jobId: id, storagePath, bucketName },
        });
        // Continue — still delete the job record
      }
    }

    // Delete job record
    const { error: deleteJobError } = await serviceClient
      .from('sys_jobs_export')
      .delete()
      .eq('id', id);

    if (deleteJobError) {
      logger.error(`[${CONTEXT}] Failed to delete job record`, {
        context: CONTEXT,
        error: deleteJobError.message,
        metadata: { jobId: id },
      });
      return NextResponse.json({ error: 'Failed to delete asset' }, { status: 500 });
    }

    logger.info(`[${CONTEXT}] Audio asset deleted`, {
      context: CONTEXT,
      metadata: { jobId: id, storagePath, bucketName },
    });

    return NextResponse.json({ success: true, message: 'Asset deleted' });
  } catch (error) {
    logger.error(`[${CONTEXT}] Unexpected error`, {
      context: CONTEXT,
      error: error instanceof Error ? error.message : 'Unknown',
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
