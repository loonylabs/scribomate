/**
 * POST /api/exports/story-video-teaser/initiate
 *
 * Initiates an asynchronous story video teaser export job.
 * Renders a sub-range of the Remotion composition via frameRange, then applies
 * 1s fade-in / fade-out via ffmpeg. Uploads the result to GDrive as a separate
 * file — does not overwrite the full story video.
 *
 * @since Teaser Export v1.0
 */

import { NextRequest } from 'next/server';
import fs from 'fs';
import {
  ExportJobOrchestrator,
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
  type ExportConfig,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createStoryVideoTeaserMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { renderTeaserVideo } from '@/lib/services/exports/teaserVideoRender.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import {
  initiateStoryVideoTeaserRequestSchema,
  type InitiateStoryVideoTeaserRequestBody,
} from '@/lib/api/schemas/video.schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { StoryScene, WatermarkConfig, KaraokeConfig, SectionAudioTrack } from '@/remotion/types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { generateStorageProxyToken } from '@/lib/auth/storageProxyToken';

// ============================================
// SIGNED URL REFRESH (copied from story-video route)
// ============================================

function parseSignedUrl(url: string): { origin: string; bucket: string; storagePath: string } | null {
  try {
    const parsed = new URL(url);
    const signedMatch = parsed.pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
    if (signedMatch) return { origin: parsed.origin, bucket: decodeURIComponent(signedMatch[1]), storagePath: decodeURIComponent(signedMatch[2]) };
    const publicMatch = parsed.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (publicMatch) return { origin: parsed.origin, bucket: decodeURIComponent(publicMatch[1]), storagePath: decodeURIComponent(publicMatch[2]) };
    return null;
  } catch {
    return null;
  }
}

function buildSignedInternalProxyUrl(fileId: string): string {
  const port = process.env.PORT || '3000';
  const token = generateStorageProxyToken(fileId);
  return `http://127.0.0.1:${port}/api/storage/internal-proxy?id=${encodeURIComponent(fileId)}&provider=google_drive&spt=${token}`;
}

async function resolveRenderUrl(
  url: string,
  mediaRef: MediaRef | undefined,
  supabase: SupabaseClient<Database>,
): Promise<string> {
  if (mediaRef && mediaRef.kind === 'gdrive' && mediaRef.fileId) {
    return buildSignedInternalProxyUrl(mediaRef.fileId);
  }
  if (!url) return url;
  if (url.includes('/api/storage/proxy') || url.includes('/api/storage/internal-proxy')) {
    const match = url.match(/[?&]id=([^&]+)/);
    if (match) return buildSignedInternalProxyUrl(decodeURIComponent(match[1]));
  }
  const parsed = parseSignedUrl(url);
  if (!parsed) return url;
  const { data, error } = await supabase.storage.from(parsed.bucket).createSignedUrl(parsed.storagePath, 3600);
  if (error || !data) return url;
  return data.signedUrl.startsWith('http') ? data.signedUrl : `${parsed.origin}${data.signedUrl}`;
}

async function refreshSceneUrls(scenes: StoryScene[], supabase: SupabaseClient<Database>): Promise<StoryScene[]> {
  return Promise.all(scenes.map(async (scene) => ({
    ...scene,
    audioUrl: await resolveRenderUrl(scene.audioUrl, scene.audioMediaRef, supabase),
    imageUrl: await resolveRenderUrl(scene.imageUrl, scene.imageMediaRef, supabase),
    items: scene.items
      ? await Promise.all(scene.items.map(async (item) => ({
          ...item,
          url: await resolveRenderUrl(item.url, item.mediaRef, supabase),
        })))
      : undefined,
    images: scene.images
      ? await Promise.all(scene.images.map(async (img) => ({
          ...img,
          url: await resolveRenderUrl(img.url, img.mediaRef, supabase),
        })))
      : undefined,
  })));
}

// 2 minutes — teasers are short sub-range renders
export const maxDuration = 120;

interface TeaserContext {
  bookTitle: string;
}

/**
 * Background worker: render teaser + upload + complete job
 */
async function processTeaserJob(
  jobId: string,
  userId: string,
  params: InitiateStoryVideoTeaserRequestBody,
  _context: TeaserContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();
  let outputPath: string | undefined;

  try {
    logger.info('[Teaser Export] Job started', {
      context: 'processTeaserJob',
      metadata: {
        jobId,
        sceneCount: params.scenes.length,
        format: params.format,
        teaserStartSeconds: params.teaserStartSeconds,
        teaserEndSeconds: params.teaserEndSeconds,
      },
    });

    await markJobProcessing(supabase, jobId);

    // Refresh signed URLs
    const freshScenes = await refreshSceneUrls(params.scenes, supabase);

    const freshSectionAudioTracks = params.sectionAudioTracks
      ? await Promise.all(params.sectionAudioTracks.map(async (track) => ({
          ...track,
          audioUrl: await resolveRenderUrl(track.audioUrl as string, track.audioMediaRef, supabase),
        })))
      : undefined;

    const freshSfxTracks = params.sfxTracks
      ? await Promise.all(params.sfxTracks.map(async (track) => ({
          ...track,
          url: await resolveRenderUrl(track.url, track.mediaRef, supabase),
        })))
      : undefined;

    const freshMusicTracks = params.musicTracks
      ? await Promise.all(params.musicTracks.map(async (track) => ({
          ...track,
          url: await resolveRenderUrl(track.url, track.mediaRef, supabase),
        })))
      : undefined;

    const freshOverlayTracks = params.overlayTracks
      ? await Promise.all(params.overlayTracks.map(async (track) => ({
          ...track,
          url: await resolveRenderUrl(track.url, undefined, supabase),
        })))
      : undefined;

    // Render teaser (Remotion frameRange + ffmpeg fades)
    const renderResult = await renderTeaserVideo({
      jobId,
      scenes: freshScenes,
      format: params.format,
      totalDurationFrames: params.totalDurationFrames,
      teaserStartSeconds: params.teaserStartSeconds,
      teaserEndSeconds: params.teaserEndSeconds,
      fadeInSeconds: params.fadeInSeconds,
      fadeOutSeconds: params.fadeOutSeconds,
      sfxTracks: freshSfxTracks,
      musicTracks: freshMusicTracks,
      overlayTracks: freshOverlayTracks,
      textOverlayTracks: params.textOverlayTracks,
      sectionAudioTracks: freshSectionAudioTracks as SectionAudioTrack[] | undefined,
      watermark: params.watermark as WatermarkConfig | undefined,
      karaokeConfig: params.karaokeConfig as KaraokeConfig | undefined,
    });
    outputPath = renderResult.outputPath;

    const fileBuffer = fs.readFileSync(outputPath);
    const fileSize = fileBuffer.length;

    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processTeaserJob');
    if (storageAuth.aborted) return;

    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(fileBuffer, {
          fileName: 'teaser.mp4',
          folder: `${userId}/${params.bookId}/teasers`,
          mimeType: 'video/mp4',
          authToken: currentAuthToken || undefined,
        }),
      'Teaser Video Upload',
      {},
      storageAuth.refreshCallback
        ? async (error) => {
            if (error instanceof StorageAdapterError && error.code === 'AUTH_EXPIRED') {
              const newToken = await storageAuth.refreshCallback!();
              if (newToken) currentAuthToken = newToken;
            }
          }
        : undefined
    );

    const baseMetadata = createStoryVideoTeaserMetadata({
      duration_seconds: renderResult.durationSeconds,
      scene_count: params.scenes.length,
      aspect_ratio: params.format,
      teaser_start_seconds: params.teaserStartSeconds,
      teaser_end_seconds: params.teaserEndSeconds,
      language: params.language,
    });

    const metadata = setStorageRef(baseMetadata, storageRef);

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: EXPORT_CONFIG.pricing.storyVideoTeaser.credits,
      cost_dollars: 0,
      metadata,
    });

    logger.info('[Teaser Export] Job completed', {
      context: 'processTeaserJob',
      metadata: { jobId, processingDurationMs, fileSize, durationSeconds: renderResult.durationSeconds },
    });
  } catch (error) {
    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
      logger.error('[Teaser Export] Storage error', {
        context: 'processTeaserJob',
        error: errorMessage,
        metadata: { jobId, errorCode: error.code, provider: error.provider },
      });
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('[Teaser Export] Job failed', {
        context: 'processTeaserJob',
        metadata: { jobId, error: errorMessage },
      });
    }
    await markJobError(supabase, jobId, errorMessage);
  } finally {
    if (outputPath) {
      try { fs.unlinkSync(outputPath); } catch { /* non-critical */ }
    }
  }
}

// ============================================
// ORCHESTRATOR CONFIG
// ============================================

const teaserConfig: ExportConfig<InitiateStoryVideoTeaserRequestBody, TeaserContext> = {
  exportType: 'story-video-teaser',
  requestSchema: initiateStoryVideoTeaserRequestSchema,
  logPrefix: '[Teaser Export]',

  estimateCost: () => EXPORT_CONFIG.pricing.storyVideoTeaser.credits,

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'story-video-teaser',
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'story-video-teaser',
  }),

  initialMetadata: (params) => createStoryVideoTeaserMetadata({
    teaser_start_seconds: params.teaserStartSeconds,
    teaser_end_seconds: params.teaserEndSeconds,
    language: params.language,
  }),

  fetchContext: async (params, _userId, supabase) => {
    const { data: book } = await supabase
      .from('cnt_books')
      .select('title')
      .eq('id', params.bookId)
      .single();
    return { bookTitle: book?.title || 'Untitled' };
  },

  processJob: async (jobId, userId, params, context) => {
    processTeaserJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Teaser Export] Background worker error', {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    bookTitle: context.bookTitle,
    teaserStartSeconds: params.teaserStartSeconds,
    teaserEndSeconds: params.teaserEndSeconds,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.storyVideoTeaser,
    message: 'Teaser rendering started',
  }),
};

// ============================================
// HANDLER
// ============================================

export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(teaserConfig);
  return orchestrator.handle(request);
}
