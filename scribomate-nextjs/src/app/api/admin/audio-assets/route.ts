/**
 * Admin Audio Assets Management API
 *
 * GET  /api/admin/audio-assets - List all audio assets (admin view, all statuses)
 * POST /api/admin/audio-assets - Generate or upload an audio asset
 *
 * Uses the sys_jobs_export job pattern with the same lifecycle helpers
 * as all other export types (markJobProcessing/Completed/Error).
 * Admin-only: requireAdmin() instead of book ownership check.
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, getUserRole } from '@/lib/auth/requireAdmin';
import { logger } from '@/lib/logging';
import {
  generateAudioAssetSchema,
  uploadAudioAssetSchema,
  type AudioAssetType,
} from '@/lib/api/schemas/audio-assets.schemas';
import {
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createAudioAssetMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { EXPORT_CONFIG, type ExportType } from '@/lib/config/exports.config';
import type { Json } from '@/lib/supabase/database.types';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';

const CONTEXT = 'api/admin/audio-assets';

/** Map asset type to export type */
function toExportType(type: AudioAssetType): ExportType {
  return type === 'sfx' ? 'audio-asset-sfx' : 'audio-asset-music';
}

/** Map asset type to bucket name */
function toBucketName(type: AudioAssetType): string {
  return type === 'sfx' ? 'sound-effects' : 'background-music';
}

/**
 * Background worker: generate audio via TTA middleware, upload to bucket, complete job.
 */
async function processAudioGeneration(
  jobId: string,
  userId: string,
  input: {
    type: AudioAssetType;
    prompt: string;
    displayName: string;
    category: string;
    durationSeconds?: number;
    tags?: string[];
    loop?: boolean;
  }
): Promise<void> {
  const serviceClient = createExportServiceClient();
  const startTime = Date.now();

  try {
    await markJobProcessing(serviceClient, jobId);

    // Lazy-load TTA service (avoids import if ELEVENLABS_API_KEY not set)
    const { getTTAService } = await import('@/lib/services/tta/ttaService');
    const ttaService = getTTAService();

    // Build TTA request based on type
    const ttaRequest = input.type === 'sfx'
      ? {
          type: 'sound_effect' as const,
          prompt: input.prompt,
          durationSeconds: input.durationSeconds ?? 5,
          loop: input.loop,
        }
      : {
          type: 'music' as const,
          prompt: input.prompt,
          musicLengthMs: input.durationSeconds ? input.durationSeconds * 1000 : 30000,
        };

    const ttaResponse = await ttaService.generate(ttaRequest);

    if (!ttaResponse.audio || ttaResponse.audio.length === 0) {
      throw new Error('TTA returned no audio data');
    }

    const audio = ttaResponse.audio[0];
    const audioBuffer = Buffer.from(audio.data, 'base64');
    const extension = audio.contentType === 'audio/wav' ? 'wav' : 'mp3';
    const sanitizedName = input.displayName
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    const fileName = `${sanitizedName}-${jobId.slice(0, 8)}.${extension}`;
    const storagePath = `${input.category}/${fileName}`;
    const bucketName = toBucketName(input.type);

    // Upload to Supabase Storage
    const { error: uploadError } = await serviceClient.storage
      .from(bucketName)
      .upload(storagePath, audioBuffer, {
        contentType: audio.contentType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Storage upload failed: ${uploadError.message}`);
    }

    // Generate signed URL for file_url
    const { data: signedUrlData, error: signedUrlError } = await serviceClient.storage
      .from(bucketName)
      .createSignedUrl(storagePath, 86400);

    if (signedUrlError || !signedUrlData?.signedUrl) {
      throw new Error('Failed to generate signed URL after upload');
    }

    const durationSeconds = audio.durationMs
      ? audio.durationMs / 1000
      : input.durationSeconds;

    const metadata = createAudioAssetMetadata({
      displayName: input.displayName,
      category: input.category,
      durationSeconds,
      source: 'generated',
      prompt: input.prompt,
      provider: ttaResponse.metadata.provider,
      model: ttaResponse.metadata.model,
      format: extension,
      tags: input.tags,
      storagePath,
    });

    const exportType = toExportType(input.type);
    const credits = exportType === 'audio-asset-sfx'
      ? EXPORT_CONFIG.pricing.audioAssetSfx.credits
      : EXPORT_CONFIG.pricing.audioAssetMusic.credits;

    await markJobCompleted(serviceClient, jobId, {
      file_size_bytes: audioBuffer.length,
      processing_duration_ms: Date.now() - startTime,
      credits_deducted: credits,
      metadata: metadata as unknown as ExportJobMetadata,
    });

    logger.info(`[${CONTEXT}] Audio asset generated successfully`, {
      context: CONTEXT,
      metadata: { jobId, type: input.type, storagePath, durationSeconds },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`[${CONTEXT}] Audio generation failed`, {
      context: CONTEXT,
      error: message,
      metadata: { jobId },
    });
    await markJobError(serviceClient, jobId, message).catch(() => {});
  }
}

/**
 * GET /api/admin/audio-assets
 * List all audio assets (admin view — includes all statuses).
 */
export async function GET(request: NextRequest) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type'); // 'sfx' | 'music'
    const category = searchParams.get('category');
    const source = searchParams.get('source'); // 'generated' | 'uploaded'

    const serviceClient = createExportServiceClient();

    let query = serviceClient
      .from('sys_jobs_export')
      .select('id, user_id, export_type, status, file_url, file_size_bytes, metadata, error_message, created_at, completed_at')
      .in('export_type', ['audio-asset-sfx', 'audio-asset-music'])
      .order('created_at', { ascending: false })
      .limit(200);

    if (type === 'sfx') {
      query = query.eq('export_type', 'audio-asset-sfx');
    } else if (type === 'music') {
      query = query.eq('export_type', 'audio-asset-music');
    }

    const { data, error } = await query;

    if (error) {
      logger.error(`[${CONTEXT}] Failed to list audio assets`, {
        context: CONTEXT,
        error: error.message,
      });
      return NextResponse.json({ error: 'Failed to list audio assets' }, { status: 500 });
    }

    // Apply metadata-level filters (category, source) in JS
    let assets = data || [];

    if (category || source) {
      assets = assets.filter((job) => {
        const meta = job.metadata as Record<string, any> | null;
        const audioAsset = meta?.audioAsset;
        if (!audioAsset) return false;
        if (category && audioAsset.category !== category) return false;
        if (source && audioAsset.source !== source) return false;
        return true;
      });
    }

    // Resolve URLs on demand from metadata.storage (admin UI plays previews → stream)
    const enrichedAssets = await Promise.all(
      assets.map(async (job) => ({
        ...job,
        // Admin asset gallery surfaces a direct Google-Drive download URL —
        // no Railway egress when admins inspect or download assets.
        file_url: buildDownloadUrl(job) ?? job.file_url,
      }))
    );

    return NextResponse.json({ success: true, data: enrichedAssets });
  } catch (error) {
    logger.error(`[${CONTEXT}] Unexpected error`, {
      context: CONTEXT,
      error: error instanceof Error ? error.message : 'Unknown',
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/admin/audio-assets
 * Generate (action=generate) or upload (action=upload) an audio asset.
 */
export async function POST(request: NextRequest) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  const userInfo = await getUserRole();
  if (!userInfo) {
    return NextResponse.json({ error: 'Failed to get user info' }, { status: 500 });
  }

  const contentType = request.headers.get('content-type') || '';

  // ── UPLOAD (multipart/form-data) ──────────────────────────────
  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ error: 'No file provided' }, { status: 400 });
      }

      // Validate MIME type
      if (!file.type.startsWith('audio/')) {
        return NextResponse.json({ error: 'File must be an audio file' }, { status: 400 });
      }

      // Parse metadata fields from form data
      const rawMeta = {
        type: formData.get('type') as string,
        displayName: formData.get('displayName') as string,
        category: formData.get('category') as string,
        durationSeconds: formData.get('durationSeconds')
          ? Number(formData.get('durationSeconds'))
          : undefined,
        tags: formData.get('tags')
          ? JSON.parse(formData.get('tags') as string)
          : undefined,
      };

      const parsed = uploadAudioAssetSchema.safeParse(rawMeta);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Invalid metadata', details: parsed.error.flatten() },
          { status: 400 }
        );
      }

      const input = parsed.data;
      const serviceClient = createExportServiceClient();
      const exportType = toExportType(input.type);
      const bucketName = toBucketName(input.type);

      // Build storage path
      const extension = file.name.split('.').pop() || 'mp3';
      const sanitizedName = input.displayName
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      const uniqueSuffix = crypto.randomUUID().slice(0, 8);
      const fileName = `${sanitizedName}-${uniqueSuffix}.${extension}`;
      const storagePath = `${input.category}/${fileName}`;

      // Upload file to bucket
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const { error: uploadError } = await serviceClient.storage
        .from(bucketName)
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        logger.error(`[${CONTEXT}] Upload failed`, {
          context: CONTEXT,
          error: uploadError.message,
        });
        return NextResponse.json(
          { error: `Upload failed: ${uploadError.message}` },
          { status: 500 }
        );
      }

      // Generate signed URL
      const { data: signedUrlData } = await serviceClient.storage
        .from(bucketName)
        .createSignedUrl(storagePath, 86400);

      const metadata = createAudioAssetMetadata({
        displayName: input.displayName,
        category: input.category,
        durationSeconds: input.durationSeconds,
        source: 'uploaded',
        format: extension,
        tags: input.tags,
        storagePath,
      });

      // Create job directly as COMPLETED (synchronous upload)
      // Note: book_id is nullable (migration 20260225120000) but generated types lag behind
      const { data: job, error: insertError } = await serviceClient
        .from('sys_jobs_export')
        .insert({
          user_id: userInfo.userId,
          book_id: null,
          export_type: exportType,
          status: 'COMPLETED',
          file_url: null, // file_url deprecated — buildFileUrl reads metadata.storage instead
          file_size_bytes: buffer.length,
          metadata: metadata as unknown as Json,
          completed_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      if (insertError) {
        logger.error(`[${CONTEXT}] Failed to create job record`, {
          context: CONTEXT,
          error: insertError.message,
        });
        return NextResponse.json({ error: 'Failed to save asset' }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        jobId: job.id,
        status: 'COMPLETED',
        message: 'Audio asset uploaded successfully',
      });
    } catch (error) {
      logger.error(`[${CONTEXT}] Upload error`, {
        context: CONTEXT,
        error: error instanceof Error ? error.message : 'Unknown',
      });
      return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
    }
  }

  // ── GENERATE (application/json) ───────────────────────────────
  try {
    const body = await request.json();
    const parsed = generateAudioAssetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const serviceClient = createExportServiceClient();
    const exportType = toExportType(input.type);

    // Duplicate detection: check for active jobs with same type + prompt
    const { data: activeJobs } = await serviceClient
      .from('sys_jobs_export')
      .select('id, created_at')
      .eq('export_type', exportType)
      .in('status', ['PENDING', 'PROCESSING'])
      .eq('user_id', userInfo.userId);

    if (activeJobs && activeJobs.length > 0) {
      // Auto-recover stale jobs (same pattern as ExportJobOrchestrator)
      const STALE_THRESHOLD_MS = 3 * 60 * 1000;
      for (const staleJob of activeJobs) {
        const age = Date.now() - new Date(staleJob.created_at).getTime();
        if (age > STALE_THRESHOLD_MS) {
          await markJobError(serviceClient, staleJob.id, 'Auto-recovered: stale job');
        } else {
          return NextResponse.json(
            { error: 'An audio generation is already in progress', jobId: staleJob.id },
            { status: 409 }
          );
        }
      }
    }

    // Create job as PENDING
    const metadata = createAudioAssetMetadata({
      displayName: input.displayName,
      category: input.category,
      source: 'generated',
      prompt: input.prompt,
      tags: input.tags,
      storagePath: '', // Will be set on completion
    });

    // Note: book_id is nullable (migration 20260225120000) but generated types lag behind
    const { data: job, error: insertError } = await serviceClient
      .from('sys_jobs_export')
      .insert({
        user_id: userInfo.userId,
        book_id: null,
        export_type: exportType,
        status: 'PENDING',
        metadata: metadata as unknown as Json,
      })
      .select('id')
      .single();

    if (insertError) {
      logger.error(`[${CONTEXT}] Failed to create job`, {
        context: CONTEXT,
        error: insertError.message,
      });
      return NextResponse.json({ error: 'Failed to create job' }, { status: 500 });
    }

    // Fire-and-forget background worker
    processAudioGeneration(job.id, userInfo.userId, input).catch((err) => {
      logger.error(`[${CONTEXT}] Background worker uncaught error`, {
        context: CONTEXT,
        error: err instanceof Error ? err.message : 'Unknown',
        metadata: { jobId: job.id },
      });
    });

    return NextResponse.json({
      success: true,
      jobId: job.id,
      status: 'PENDING',
      message: 'Audio generation started',
    });
  } catch (error) {
    logger.error(`[${CONTEXT}] Generate error`, {
      context: CONTEXT,
      error: error instanceof Error ? error.message : 'Unknown',
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
