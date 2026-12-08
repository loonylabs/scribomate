/**
 * POST /api/exports/story-video/initiate
 *
 * Initiates an asynchronous story video export job.
 * Uses @remotion/renderer for server-side MP4 rendering.
 *
 * The client sends the exact scenes + settings that the Remotion Player uses,
 * guaranteeing 1:1 parity between preview and exported video.
 *
 * @since Story Video Export v1.0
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
import { createStoryVideoMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { renderStoryVideo } from '@/lib/services/exports/storyVideoRender.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import {
  initiateStoryVideoRequestSchema,
  type InitiateStoryVideoRequestBody,
} from '@/lib/api/schemas/video.schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import type { Database } from '@/lib/supabase/database.types';
import type { StoryScene, WatermarkConfig, KaraokeConfig, SectionAudioTrack } from '@/remotion/types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { generateStorageProxyToken } from '@/lib/auth/storageProxyToken';
import { requireAdmin } from '@/lib/auth/requireAdmin';

// ============================================
// SIGNED URL REFRESH
// ============================================

/**
 * Parses a Supabase storage URL (signed or public) and extracts bucket + storage path.
 * Signed pattern: {origin}/storage/v1/object/sign/{bucket}/{path}?token=...
 * Public pattern: {origin}/storage/v1/object/public/{bucket}/{path}
 * Returns null if URL doesn't match either pattern.
 */
function parseSignedUrl(url: string): { origin: string; bucket: string; storagePath: string } | null {
  try {
    const parsed = new URL(url);
    // Signed URL pattern
    const signedMatch = parsed.pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
    if (signedMatch) return { origin: parsed.origin, bucket: decodeURIComponent(signedMatch[1]), storagePath: decodeURIComponent(signedMatch[2]) };
    // Public URL pattern (legacy — buckets may have been switched to private)
    const publicMatch = parsed.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (publicMatch) return { origin: parsed.origin, bucket: decodeURIComponent(publicMatch[1]), storagePath: decodeURIComponent(publicMatch[2]) };
    return null;
  } catch {
    return null;
  }
}

/**
 * Build a server-fetchable URL for a given GDrive fileId: the internal-proxy
 * route on `127.0.0.1` with a signed token (`spt`). `<img>`/`<video>`/
 * `<audio>` elements in the Remotion composition consume this URL directly,
 * and the proxy route verifies the token server-side.
 *
 * This is the canonical server-render URL — preferred over any string form
 * of `drive.google.com/uc` / Supabase signed URL / bare fileId that might
 * still be in older client payloads.
 */
function buildSignedInternalProxyUrl(fileId: string): string {
  const port = process.env.PORT || '3000';
  const token = generateStorageProxyToken(fileId);
  return `http://127.0.0.1:${port}/api/storage/internal-proxy?id=${encodeURIComponent(fileId)}&provider=google_drive&spt=${token}`;
}

/**
 * Resolve a Remotion composition URL for the server-render. Prefers the
 * typed `mediaRef` (source of truth) over the string `url`. Callers that
 * have both should pass both — this helper picks the right one.
 *
 * Legacy URL shapes (`/api/storage/proxy?…` and Supabase signed URLs) are
 * still handled for older jobs whose payloads predate the MediaRef
 * propagation.
 */
async function resolveRenderUrl(
  url: string,
  mediaRef: MediaRef | undefined,
  supabase: SupabaseClient<Database>,
): Promise<string> {
  // Preferred path — typed source of truth.
  if (mediaRef && mediaRef.kind === 'gdrive' && mediaRef.fileId) {
    return buildSignedInternalProxyUrl(mediaRef.fileId);
  }

  if (!url) return url;

  // Legacy path: parse fileId out of a proxy URL shape.
  if (
    url.includes('/api/storage/proxy') ||
    url.includes('/api/storage/internal-proxy')
  ) {
    const match = url.match(/[?&]id=([^&]+)/);
    if (match) return buildSignedInternalProxyUrl(decodeURIComponent(match[1]));
  }

  // Supabase signed URL refresh.
  const parsed = parseSignedUrl(url);
  if (!parsed) return url;

  const { data, error } = await supabase.storage
    .from(parsed.bucket)
    .createSignedUrl(parsed.storagePath, 3600);
  if (error || !data) return url;
  return data.signedUrl.startsWith('http')
    ? data.signedUrl
    : `${parsed.origin}${data.signedUrl}`;
}

/**
 * Rewrites every URL in a scenes array to its server-render form. Uses
 * `mediaRef.fileId` when available (canonical), otherwise falls back to
 * URL-string parsing for legacy payloads.
 */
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

// 5 minutes — Remotion render can take a while for longer videos
export const maxDuration = 300;

interface StoryVideoContext {
  bookTitle: string;
}

/**
 * Background worker: render + upload + complete job
 */
async function processStoryVideoJob(
  jobId: string,
  userId: string,
  params: InitiateStoryVideoRequestBody,
  context: StoryVideoContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();
  let outputPath: string | undefined;

  try {
    logger.info('[Story Video Export] Job started', {
      context: 'processStoryVideoJob',
      metadata: {
        jobId,
        sceneCount: params.scenes.length,
        format: params.format,
        totalDurationFrames: params.totalDurationFrames,
      },
    });

    // 1. Update job → PROCESSING
    await markJobProcessing(supabase, jobId);

    // 2. Refresh signed URLs — they may have expired since the client loaded the scenes
    const freshScenes = await refreshSceneUrls(params.scenes, supabase);

    // 2b. Refresh section audio track URLs — prefer `audioMediaRef` when
    //     present (new payloads), fall back to URL parsing for legacy.
    const freshSectionAudioTracks = params.sectionAudioTracks
      ? await Promise.all(params.sectionAudioTracks.map(async (track) => ({
          ...track,
          audioUrl: await resolveRenderUrl(track.audioUrl as string, track.audioMediaRef, supabase),
        })))
      : undefined;

    // 2c. Refresh SFX/Music/Overlay track URLs (signed URLs may have expired).
    //     SFX/Music carry an optional `mediaRef` for user-uploaded audio so the
    //     server can fetch via signed-internal-proxy when the client `url`
    //     is a session-scoped blob: URL.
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

    // 3. Build karaoke config — inject sectionTimestamps from cnt_book_sections (KAR02)
    let karaokeConfig: KaraokeConfig | undefined = params.karaokeConfig as KaraokeConfig | undefined;
    if (karaokeConfig?.enabled && params.bookId) {
      const sectionRepo = createBookSectionRepository(supabase);
      const exportLocale = params.language;
      let sectionTimestamps: Record<string, Array<{ word: string; start: number; end: number }>>;

      if (exportLocale) {
        sectionTimestamps = await sectionRepo.loadKaraokeTimestampsByBookId(params.bookId, exportLocale);
      } else {
        // No locale specified — try all locales, pick any section that has timestamps
        sectionTimestamps = await sectionRepo.loadKaraokeTimestampsByBookId(params.bookId, 'de');
        if (Object.keys(sectionTimestamps).length === 0) {
          sectionTimestamps = await sectionRepo.loadKaraokeTimestampsByBookId(params.bookId, 'en');
        }
      }

      if (Object.keys(sectionTimestamps).length > 0) {
        karaokeConfig = { ...karaokeConfig, sectionTimestamps };
      }
    }

    // 4. Render via Remotion (bundle is cached after first call)
    const renderResult = await renderStoryVideo({
      jobId,
      scenes: freshScenes,
      format: params.format,
      totalDurationFrames: params.totalDurationFrames,
      sfxTracks: freshSfxTracks,
      musicTracks: freshMusicTracks,
      overlayTracks: freshOverlayTracks,
      textOverlayTracks: params.textOverlayTracks,
      sectionAudioTracks: freshSectionAudioTracks as SectionAudioTrack[] | undefined,
      watermark: params.watermark as WatermarkConfig | undefined,
      karaokeConfig,
    });
    outputPath = renderResult.outputPath;

    // 4. Read rendered file and upload via Storage Adapter (GDSA-04)
    const fileBuffer = fs.readFileSync(outputPath);
    const fileSize = fileBuffer.length;

    // Validate storage auth (after render, before upload)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processStoryVideoJob');
    if (storageAuth.aborted) return;

    // Upload via adapter with retry (GDSA-06)
    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(fileBuffer, {
          fileName: 'video.mp4',
          folder: `${userId}/${params.bookId}/videos`,
          mimeType: 'video/mp4',
          authToken: currentAuthToken || undefined,
        }),
      'Story Video Upload',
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

    // `file_url` column is deprecated (Phase 6). UI reads the download URL
    // via `buildDownloadUrl(job)` from `metadata.storage` at request time —
    // we deliberately leave the column unset so no Railway-proxy URL leaks
    // back into the data layer.

    // Build metadata with storage reference
    const baseMetadata = createStoryVideoMetadata({
      duration_seconds: renderResult.durationSeconds,
      scene_count: params.scenes.length,
      aspect_ratio: params.format,
      language: params.language,
    });

    // Add storage reference (GDSA-04)
    const metadata = setStorageRef(baseMetadata, storageRef);

    // 5. Update job → COMPLETED
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: EXPORT_CONFIG.pricing.storyVideo.credits,
      cost_dollars: 0, // Server-side render, no external API cost
      metadata, // buildDownloadUrl(job) produces a Google-Drive-direct URL on read
    });

    logger.info('[Story Video Export] Job completed', {
      context: 'processStoryVideoJob',
      metadata: { jobId, processingDurationMs, fileSize, durationSeconds: renderResult.durationSeconds },
    });
  } catch (error) {
    // Handle storage errors with user-friendly messages (GDSA-06)
    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
      logger.error('[Story Video Export] Storage error', {
        context: 'processStoryVideoJob',
        error: errorMessage,
        metadata: { jobId, errorCode: error.code, provider: error.provider },
      });
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('[Story Video Export] Job failed', {
        context: 'processStoryVideoJob',
        metadata: { jobId, error: errorMessage },
      });
    }
    await markJobError(supabase, jobId, errorMessage);
  } finally {
    // Cleanup rendered output file
    if (outputPath) {
      try { fs.unlinkSync(outputPath); } catch { /* non-critical */ }
    }
  }
}

// ============================================
// ORCHESTRATOR CONFIG
// ============================================

const storyVideoConfig: ExportConfig<InitiateStoryVideoRequestBody, StoryVideoContext> = {
  exportType: 'story-video',
  requestSchema: initiateStoryVideoRequestSchema,
  logPrefix: '[Story Video Export]',

  estimateCost: () => EXPORT_CONFIG.pricing.storyVideo.credits,

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'story-video',
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'story-video',
  }),

  // Scope duplicate detection to the specific locale so parallel exports for
  // different languages don't block each other.
  // Only applied for translated exports (language set) — native exports use
  // the column-level filters alone (JSONB @> can't match missing keys).
  duplicateMetadataContains: (_userId, params) =>
    params.language ? { storyVideo: { language: params.language } } : {},

  initialMetadata: (params) => createStoryVideoMetadata({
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

  // Fire-and-forget — orchestrator returns 200 immediately
  processJob: async (jobId, userId, params, context) => {
    processStoryVideoJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Story Video Export] Background worker error', {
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
    sceneCount: params.scenes.length,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.storyVideo,
    message: 'Story video rendering started',
  }),
};

// ============================================
// HANDLER
// ============================================

export async function POST(request: NextRequest) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  const orchestrator = new ExportJobOrchestrator(storyVideoConfig);
  return orchestrator.handle(request);
}
