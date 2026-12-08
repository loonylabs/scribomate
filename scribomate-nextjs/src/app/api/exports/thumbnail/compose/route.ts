/**
 * POST /api/exports/thumbnail/compose
 *
 * Receives a client-rendered thumbnail image (base64 PNG from Canvas),
 * uploads it to storage, and saves the ThumbnailData to book_data.book.thumbnails[].
 *
 * No AI cost — the image is composed client-side from an existing book image
 * with overlay presets and text, then rendered via Canvas.toBlob().
 *
 * Uses ExportJobOrchestrator for consistency with other export flows.
 *
 * @since Thumbnail Compose Mode v1.0
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  ExportJobOrchestrator,
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
  type ExportConfig,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createThumbnailComposeMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { getStorageProvider, withRetry, StorageAdapterError } from '@/lib/storage';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { ThumbnailData, ThumbnailTextConfig } from '@/types/series.types';
import type { OverlayPresetId } from '@/lib/config/thumbnail';

// 30s max (just upload, no AI)
export const maxDuration = 30;

// ============================================
// TYPES + SCHEMA
// ============================================

interface ComposeParams {
  bookId: string;
  /** Base64-encoded PNG image data (from Canvas.toBlob → base64) */
  imageBase64: string;
  aspectRatio: '16:9' | '1:1' | '9:16' | '3:4';
  presetId?: string;
  overlayPresetId?: OverlayPresetId;
  overlayColor?: string;
  overlayOpacity?: number;
  titleText?: string;
  subtitleText?: string;
  textConfig?: ThumbnailTextConfig;
  /** Storage path of the source image used */
  sourceImagePath?: string;
  /** AI-generated title suggestions to persist alongside the thumbnail */
  titleSuggestions?: string[];
  /** AI-generated subtitle suggestions to persist alongside the thumbnail */
  subtitleSuggestions?: string[];
}

const ComposeParamsSchema = z.object({
  bookId: z.string().uuid(),
  imageBase64: z.string().min(100), // base64 PNG should be much larger
  aspectRatio: z.enum(['16:9', '1:1', '9:16', '3:4']).default('16:9'),
  presetId: z.string().optional(),
  overlayPresetId: z.enum([
    'bottom-bar', 'top-banner', 'diagonal-split', 'side-panel-left',
    'side-panel-right', 'cinematic-fade', 'full-darken', 'vignette',
    'left-fade', 'trapezoid-bottom',
  ]).optional(),
  overlayColor: z.string().optional(),
  overlayOpacity: z.number().min(0).max(1).optional(),
  titleText: z.string().max(200).optional(),
  subtitleText: z.string().max(200).optional(),
  titleSuggestions: z.array(z.string().max(200)).max(10).optional(),
  subtitleSuggestions: z.array(z.string().max(200)).max(10).optional(),
  textConfig: z.object({
    position: z.enum([
      'top-left', 'top-center', 'top-right',
      'middle-left', 'middle-center', 'middle-right',
      'bottom-left', 'bottom-center', 'bottom-right',
    ]),
    titleColor: z.string(),
    subtitleColor: z.string(),
    size: z.number().min(32).max(300),
    background: z.object({
      enabled: z.boolean(),
      color: z.string(),
    }),
    fontFamily: z.string().optional(),
  }).optional(),
  sourceImagePath: z.string().optional(),
});

interface ComposeContext {
  bookTitle: string;
}

// ============================================
// BACKGROUND WORKER
// ============================================

async function processComposeJob(
  jobId: string,
  userId: string,
  params: ComposeParams,
  context: ComposeContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('Thumbnail compose job started', { context: 'Thumbnail Compose', metadata: { jobId, bookId: params.bookId } });

    // 1. Mark PROCESSING
    await markJobProcessing(supabase, jobId);

    // 2. Validate storage auth
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processComposeJob');
    if (storageAuth.aborted) return;

    // 3. Decode base64 image
    const imageBuffer = Buffer.from(params.imageBase64, 'base64');
    const fileSizeBytes = imageBuffer.length;

    // 4. Upload to storage
    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(imageBuffer, {
          fileName: `thumbnail_compose_${Date.now()}.png`,
          folder: `${userId}/${params.bookId}/thumbnails`,
          mimeType: 'image/png',
          authToken: currentAuthToken || undefined,
        }),
      'Thumbnail Compose Upload',
      {},
      storageAuth.refreshCallback
        ? async (error: Error) => {
            if (error instanceof StorageAdapterError && error.code === 'AUTH_EXPIRED') {
              const newToken = await storageAuth.refreshCallback!();
              if (newToken) currentAuthToken = newToken;
            }
          }
        : undefined
    );

    // 5. The thumbnail is displayed in the UI via `<GDriveImage src={…}>`,
    //    which accepts a bare GDrive file ID and resolves it to a blob URL
    //    via `mediaRefFromProxyUrl`. Persist the bare file ID so no
    //    Railway-proxy URL leaks into `book_data`.
    const fileUrl = storageRef.provider === 'google_drive' ? storageRef.fileId : '';

    // 6. Save thumbnail to book_data.book.thumbnails[]
    const newThumbnail: ThumbnailData = {
      imageUrl: fileUrl,
      storageRef,
      prompt: 'Composed from existing image',
      thumbnailConcept: 'User-composed thumbnail',
      aspectRatio: params.aspectRatio,
      llmModel: 'none',
      ttiModel: 'none',
      generatedAt: new Date().toISOString(),
      presetId: params.presetId,
      titleText: params.titleText,
      subtitleText: params.subtitleText,
      textConfig: params.textConfig,
      titleSuggestions: params.titleSuggestions?.length ? params.titleSuggestions : undefined,
      subtitleSuggestions: params.subtitleSuggestions?.length ? params.subtitleSuggestions : undefined,
      source: 'compose',
      overlayConfig: params.overlayPresetId ? {
        presetId: params.overlayPresetId,
        color: params.overlayColor || '#000000',
        opacity: params.overlayOpacity ?? 0.5,
      } : undefined,
      sourceImagePath: params.sourceImagePath,
    };

    // Atomic merge: read fresh book_data
    const { data: freshBook } = await supabase
      .from('cnt_books')
      .select('book_data, version')
      .eq('id', params.bookId)
      .single() as { data: { book_data: Record<string, unknown> | null; version: number } | null; error: unknown };

    const freshBookData = freshBook?.book_data || {};
    const freshBookObj = (freshBookData as Record<string, unknown>).book as Record<string, unknown> || {};

    // Backward compat: migrate old single thumbnail into array
    let existingThumbnails: ThumbnailData[] = [];
    if (Array.isArray(freshBookObj.thumbnails)) {
      existingThumbnails = freshBookObj.thumbnails as ThumbnailData[];
    } else if (freshBookObj.thumbnail && typeof freshBookObj.thumbnail === 'object') {
      existingThumbnails = [freshBookObj.thumbnail as ThumbnailData];
    }

    const updatedThumbnails = [...existingThumbnails, newThumbnail];
    const newActiveIndex = updatedThumbnails.length - 1;

    const { thumbnail: _legacyThumb, ...restBookObj } = freshBookObj;
    const updatedBookData = {
      ...freshBookData,
      book: {
        ...restBookObj,
        thumbnails: updatedThumbnails,
        activeThumbnailIndex: newActiveIndex,
      },
    };

    const { error: updateError } = await supabase
      .from('cnt_books')
      .update({
        book_data: updatedBookData as unknown as Json,
        version: (freshBook?.version || 0) + 1,
        last_modified_at: new Date().toISOString(),
      })
      .eq('id', params.bookId);

    if (updateError) {
      logger.error('Failed to save compose thumbnail to book_data', {
        context: 'processComposeJob',
        error: updateError.message,
        metadata: { jobId, bookId: params.bookId },
      });
    }

    // 7. Build metadata + mark completed
    let metadata: ExportJobMetadata = createThumbnailComposeMetadata({
      aspect_ratio: params.aspectRatio,
      preset_id: params.presetId,
      overlay_preset_id: params.overlayPresetId,
      overlay_color: params.overlayColor,
      overlay_opacity: params.overlayOpacity,
      title_text: params.titleText,
      subtitle_text: params.subtitleText,
      text_config: params.textConfig as Record<string, unknown> | undefined,
      source_image_path: params.sourceImagePath,
    });

    metadata = setStorageRef(metadata, storageRef);

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSizeBytes,
      processing_duration_ms: processingDurationMs,
      credits_deducted: 0,
      cost_dollars: 0,
      metadata, // buildFileUrl uses storage reference here
    });

    logger.info('Thumbnail compose job completed', { context: 'Thumbnail Compose', metadata: { jobId, processingDurationMs } });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Thumbnail compose job failed', { context: 'Thumbnail Compose', metadata: { jobId }, error: errorMessage });
    await markJobError(supabase, jobId, errorMessage);
  }
}

// ============================================
// ORCHESTRATOR CONFIG
// ============================================

const composeConfig: ExportConfig<ComposeParams, ComposeContext> = {
  exportType: 'thumbnail-compose',
  requestSchema: ComposeParamsSchema,
  logPrefix: '[Thumbnail Compose]',

  // Compose is free (no TTI call, just an image-merge operation).
  estimateCost: () => 0,

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: null,
    export_type: 'thumbnail-compose',
  }),

  initialMetadata: (params) => ({
    thumbnailCompose: {
      aspect_ratio: params.aspectRatio,
      overlay_preset_id: params.overlayPresetId,
    },
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
  }),

  fetchContext: async (params, _userId, supabase) => {
    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('title')
      .eq('id', params.bookId)
      .single();

    if (error || !book) {
      throw new Error('Book not found');
    }

    return { bookTitle: book.title || 'Untitled' };
  },

  processJob: async (jobId, userId, params, context) => {
    processComposeJob(jobId, userId, params, context).catch((err) => {
      logger.error('Background worker error', { context: 'Thumbnail Compose', error: String(err) });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    bookId: params.bookId,
    bookTitle: context.bookTitle,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.thumbnailCompose,
    message: 'Thumbnail compose upload started',
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(composeConfig);
  return orchestrator.handle(request);
}
