/**
 * Public Audio Assets API
 *
 * GET /api/audio-assets - List all available audio assets for authenticated users.
 *
 * Returns COMPLETED audio-asset-sfx and audio-asset-music jobs with fresh signed URLs.
 * Used by MusicPickerModal and SFXPickerModal in the Timeline Editor.
 *
 * RLS policy `sys_jobs_export_select_audio_assets` grants all authenticated users
 * SELECT access to these export types.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createExportServiceClient } from '@/lib/services/exports/ExportJobOrchestrator';
import { isAudioAssetMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { logger } from '@/lib/logging';

const CONTEXT = 'api/audio-assets';

/** Audio asset item returned to the client */
export interface AudioAssetItem {
  id: string;
  type: 'sfx' | 'music';
  name: string;
  category: string;
  url: string;
  path: string;
  size: number;
  durationSeconds?: number;
  source: 'generated' | 'uploaded';
  tags?: string[];
}

export async function GET(request: NextRequest) {
  // Require authentication (RLS handles the rest)
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const typeFilter = searchParams.get('type'); // 'sfx' | 'music'

    // Use service client for signed URL generation
    const serviceClient = createExportServiceClient();

    let query = serviceClient
      .from('sys_jobs_export')
      .select('id, export_type, file_size_bytes, metadata')
      .in('export_type', ['audio-asset-sfx', 'audio-asset-music'])
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false });

    if (typeFilter === 'sfx') {
      query = query.eq('export_type', 'audio-asset-sfx');
    } else if (typeFilter === 'music') {
      query = query.eq('export_type', 'audio-asset-music');
    }

    const { data: jobs, error } = await query;

    if (error) {
      logger.error(`[${CONTEXT}] Failed to list audio assets`, {
        context: CONTEXT,
        error: error.message,
      });
      return NextResponse.json({ error: 'Failed to list audio assets' }, { status: 500 });
    }

    if (!jobs || jobs.length === 0) {
      return NextResponse.json({ success: true, data: [] });
    }

    // Generate fresh signed URLs and map to AudioAssetItem
    const assets: AudioAssetItem[] = [];

    for (const job of jobs) {
      const metadata = job.metadata as Record<string, any> | null;
      if (!metadata || !isAudioAssetMetadata(metadata as any)) continue;

      const audioAsset = metadata.audioAsset;
      if (!audioAsset.storagePath) continue;

      const bucketName = job.export_type === 'audio-asset-sfx'
        ? 'sound-effects'
        : 'background-music';

      const { data: signedUrlData, error: signedUrlError } = await serviceClient.storage
        .from(bucketName)
        .createSignedUrl(audioAsset.storagePath, 86400); // 24h

      if (signedUrlError || !signedUrlData?.signedUrl) continue;

      assets.push({
        id: job.id,
        type: job.export_type === 'audio-asset-sfx' ? 'sfx' : 'music',
        name: audioAsset.displayName,
        category: audioAsset.category,
        url: signedUrlData.signedUrl,
        path: audioAsset.storagePath,
        size: job.file_size_bytes || 0,
        durationSeconds: audioAsset.durationSeconds,
        source: audioAsset.source,
        tags: audioAsset.tags,
      });
    }

    return NextResponse.json({ success: true, data: assets });
  } catch (error) {
    logger.error(`[${CONTEXT}] Unexpected error`, {
      context: CONTEXT,
      error: error instanceof Error ? error.message : 'Unknown',
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
