/**
 * TTV Service Wrapper
 *
 * Provides a wrapper around @loonylabs/ttv-middleware for video generation.
 * Handles provider initialization, video generation, and storage operations.
 *
 * Features:
 * - Singleton service pattern
 * - Google Veo provider in us-central1, see TTV_REGION (not an EU region; the route is admin-only)
 * - Image-to-video generation using reference images
 * - Automatic retry for rate limits
 * - Storage upload with signed URL generation
 *
 * @see TTV Integration Plan
 */

import {
  TTVService,
  GoogleVeoProvider,
  TTVProvider,
  type TTVRequest,
  type TTVResponse,
} from '@loonylabs/ttv-middleware';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import {
  type TTVGenerationRequest,
  type TTVGenerationResult,
  TTV_DEFAULT_MODEL,
  TTV_DEFAULT_DURATION,
  TTV_DEFAULT_ASPECT_RATIO,
  TTVOperationError,
} from './types';
import { logger } from '@/lib/logging';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { readStorageConfig } from '@/lib/storage/config';
import { findJobByStoragePath, resolveJobImageFileId } from '@/lib/services/exports/exportJobLookup';

// REMOVED: TTV_STORAGE_BUCKET — Supabase export buckets removed (GDS02). All storage via Google Drive.

/** US region - Veo models are only available in us-central1 (not EU yet) */
const TTV_REGION = 'us-central1';

/** Signed URL validity in seconds (1 hour) */
const SIGNED_URL_EXPIRY = 3600;

/**
 * Age descriptors for people. Veo declines prompts that state a person's age; the
 * image-to-video call already gets the character's appearance from the reference
 * image, so prompts describe actions only and these descriptors are dropped.
 */
const FILTERED_WORDS_PATTERNS = [
  // Age-specific words (case-insensitive, word boundaries)
  /\b\d{1,2}[-\s]?(?:year[-\s]?old|jährig[e]?)\b/gi,  // "6-year-old", "6 year old", "6-jährige"
  /\byoung\s+(?:girl|boy|child|witch|wizard|man|woman)\b/gi,  // "young girl", "young witch"
  /\b(?:little|small)\s+(?:girl|boy|child)\b/gi,  // "little girl", "small boy"
  /\bchild(?:ren|ish)?\b/gi,  // "child", "children", "childish"
  /\bkid(?:s)?\b/gi,  // "kid", "kids"
  /\bteen(?:age|ager|aged)?\b/gi,  // "teen", "teenage", "teenager"
  /\bminor(?:s)?\b/gi,  // "minor", "minors"
  /\bjuvenile\b/gi,  // "juvenile"
];

/**
 * Drop age descriptors from a video prompt (see FILTERED_WORDS_PATTERNS).
 * A last-resort pass: the prompt-writing LLM is already told to describe
 * actions, not ages.
 */
function sanitizePromptForVeo(prompt: string): string {
  let sanitized = prompt;

  for (const pattern of FILTERED_WORDS_PATTERNS) {
    sanitized = sanitized.replace(pattern, '');
  }

  // Clean up double spaces and trim
  sanitized = sanitized.replace(/\s{2,}/g, ' ').trim();

  return sanitized;
}

// Singleton service instance
let ttvServiceInstance: TTVService | null = null;

/**
 * Initialize and get the TTV service singleton
 *
 * @returns Initialized TTV service
 * @throws Error if Google Cloud credentials are not configured
 */
export function getTTVService(): TTVService {
  if (!ttvServiceInstance) {
    ttvServiceInstance = new TTVService();

    // Register Google Veo provider (US region, see TTV_REGION)
    const provider = new GoogleVeoProvider({
      projectId: process.env.GOOGLE_CLOUD_PROJECT!,
      location: TTV_REGION,
      // Credentials auto-detected from GOOGLE_APPLICATION_CREDENTIALS env var
      polling: {
        intervalMs: 10000,      // Check every 10 seconds
        maxIntervalMs: 30000,   // Max 30 seconds between checks
        timeoutMs: 300000,      // 5 minute timeout (video gen can be slow)
      },
    });

    ttvServiceInstance.registerProvider(provider);

    logger.info('[TTV] Service initialized with Google Veo provider', {
      context: 'TTVService',
      metadata: { region: TTV_REGION, project: process.env.GOOGLE_CLOUD_PROJECT },
    });
  }

  return ttvServiceInstance;
}

/**
 * Create Supabase client with service role key (bypasses RLS)
 * Used for storage operations
 */
function createServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new TTVOperationError(
      'Missing Supabase environment variables',
      'STORAGE_ERROR'
    );
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

/**
 * Generate a video using TTV middleware
 *
 * @param request - Generation request with prompt and options
 * @param userId - User ID for storage path
 * @param bookId - Book ID for storage path
 * @param sectionId - Section ID for storage path
 * @param momentId - Moment ID for storage path and filename
 * @returns Generation result with video data and storage info
 * @throws TTVOperationError on failure
 */
export async function generateVideo(
  request: TTVGenerationRequest,
  userId: string,
  bookId: string,
  sectionId: string,
  momentId: string,
  authToken?: string // GDSA-04
): Promise<TTVGenerationResult> {
  const service = getTTVService();

  // Drop age descriptors; the reference image defines the character
  const sanitizedPrompt = sanitizePromptForVeo(request.prompt);
  if (sanitizedPrompt !== request.prompt) {
    logger.info('[TTV] Prompt sanitized for content filter', {
      context: 'TTVService.generateVideo',
      metadata: {
        originalLength: request.prompt.length,
        sanitizedLength: sanitizedPrompt.length,
        removed: request.prompt.length - sanitizedPrompt.length,
      },
    });
  }

  // Prepare TTV request
  const ttvRequest: TTVRequest = {
    prompt: sanitizedPrompt,
    model: request.model || TTV_DEFAULT_MODEL,
    duration: request.duration || TTV_DEFAULT_DURATION,
    aspectRatio: request.aspectRatio || TTV_DEFAULT_ASPECT_RATIO,
    generateAudio: request.generateAudio ?? false,
    downloadToBuffer: true, // We need buffer for storage upload
    retry: true, // Enable built-in retry for rate limits
    dry: request.dry, // Pass dry mode flag
  };

  // Add reference image for image-to-video generation
  if (request.referenceImage) {
    ttvRequest.referenceImage = {
      base64: request.referenceImage.base64,
      mimeType: request.referenceImage.mimeType,
    };
  }

  try {
    const isDryRun = request.dry === true;

    logger.info(`[TTV] Starting video generation${isDryRun ? ' (DRY RUN)' : ''}`, {
      context: 'TTVService.generateVideo',
      metadata: {
        model: ttvRequest.model,
        duration: ttvRequest.duration,
        aspectRatio: ttvRequest.aspectRatio,
        hasReferenceImage: !!request.referenceImage,
        generateAudio: ttvRequest.generateAudio,
        dryRun: isDryRun,
      },
    });

    // Generate video (or get placeholder in dry mode)
    // Explicitly pass GOOGLE_VEO provider to avoid fallback logic
    const response: TTVResponse = await service.generate(ttvRequest, TTVProvider.GOOGLE_VEO);

    if (!response.videos[0]) {
      throw new TTVOperationError(
        'No video returned from TTV service',
        'PROVIDER_ERROR'
      );
    }

    const video = response.videos[0];
    const mimeType = video.contentType || 'video/mp4';
    const durationSeconds = video.duration || (request.duration ?? TTV_DEFAULT_DURATION);

    // Generate storage path
    const storagePath = `${userId}/${bookId}/sections/${sectionId}/moments/${momentId}.mp4`;

    // In dry mode: skip storage upload, return placeholder result
    if (isDryRun) {
      logger.info('[TTV] Dry run completed - skipping storage upload', {
        context: 'TTVService.generateVideo',
        metadata: {
          storagePath,
          promptLength: request.prompt.length,
          prompt: request.prompt.substring(0, 500) + (request.prompt.length > 500 ? '...' : ''),
        },
      });

      return {
        videoBuffer: undefined,
        videoUrl: `dry-run://placeholder/${storagePath}`,
        mimeType,
        storagePath,
        signedUrl: `dry-run://placeholder/${storagePath}`,
        durationSeconds,
        usage: {
          videosGenerated: response.usage.videosGenerated,
          totalDurationSeconds: response.usage.totalDurationSeconds,
          modelId: response.usage.modelId,
        },
        billing: undefined,
        dryRun: true,
      };
    }

    // Normal mode: Upload via Storage Adapter (GDSA-04)
    // Get video data (buffer or fetch from URL)
    let videoBuffer: Buffer;
    if (video.buffer) {
      videoBuffer = video.buffer;
    } else if (video.url) {
      // Download from temporary URL
      const downloadResponse = await fetch(video.url);
      if (!downloadResponse.ok) {
        throw new TTVOperationError(
          `Failed to download video: ${downloadResponse.statusText}`,
          'PROVIDER_ERROR'
        );
      }
      videoBuffer = Buffer.from(await downloadResponse.arrayBuffer());
    } else {
      throw new TTVOperationError(
        'No video data available from provider',
        'PROVIDER_ERROR'
      );
    }

    // Determine storage provider
    const { provider: storageProvider } = readStorageConfig();
    const adapter = getStorageProvider(storageProvider);

    // Note: Token validity is ensured by getValidToken() in caller (auto-refresh if needed)
    // Google OAuth tokens are opaque (not JWTs), so we can't decode them for expiry checks
    if (storageProvider === 'google_drive' && !authToken) {
      throw new TTVOperationError(
        'Google Drive storage requires auth token',
        'AUTH_REQUIRED'
      );
    }

    // Upload via adapter with retry (GDSA-06)
    const filename = `${momentId}.mp4`;
    const folder = `${userId}/${bookId}/sections/${sectionId}/moments`;

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(videoBuffer, {
          fileName: filename,
          folder,
          mimeType,
          authToken,
        }),
      'TTV Video Upload'
    );

    // TTV videos are played in the UI via `<GDriveVideo>` — the consumer
    // resolves the MediaRef to a blob URL through the shared cache. Persist
    // the bare GDrive `fileId` so downstream code can build a MediaRef
    // without keeping a Railway-proxy URL alive.
    const signedUrl = storageRef.provider === 'google_drive' ? storageRef.fileId : '';

    logger.info('[TTV] Video generated and uploaded successfully', {
      context: 'TTVService.generateVideo',
      metadata: {
        storagePath,
        mimeType,
        provider: storageRef.provider,
        durationSeconds,
        duration: response.metadata.duration,
        model: response.metadata.model,
      },
    });

    return {
      videoBuffer,
      videoUrl: video.url,
      mimeType,
      storagePath, // DEPRECATED: For backward compatibility
      signedUrl, // Proxy URL or signed URL
      storageRef, // NEW: For metadata storage (GDSA-04)
      durationSeconds,
      usage: {
        videosGenerated: response.usage.videosGenerated,
        totalDurationSeconds: response.usage.totalDurationSeconds,
        modelId: response.usage.modelId,
      },
      billing: response.billing
        ? {
            cost: response.billing.cost,
            currency: response.billing.currency,
            source: response.billing.source,
          }
        : undefined,
    };
  } catch (error) {
    // Re-throw TTVOperationError as-is
    if (error instanceof TTVOperationError) {
      throw error;
    }

    // Handle storage adapter errors with user-friendly messages (GDSA-06)
    if (error instanceof StorageAdapterError) {
      const friendlyMessage = getUserFriendlyErrorMessage(error);
      logger.error('[TTV] Storage upload failed', {
        context: 'TTVService.generateVideo',
        metadata: { errorCode: error.code, provider: error.provider },
      });

      throw new TTVOperationError(friendlyMessage, 'STORAGE_ERROR', error);
    }

    // Wrap other errors
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[TTV] Video generation failed', {
      context: 'TTVService.generateVideo',
      metadata: { error: message },
    });

    throw new TTVOperationError(
      `Video generation failed: ${message}`,
      'PROVIDER_ERROR',
      error instanceof Error ? error : undefined
    );
  }
}

/**
 * Get a permanent proxy URL for an existing video.
 *
 * GDrive proxy URLs don't expire, so "refreshing" means looking up the
 * GDrive fileId from sys_jobs_export and constructing the proxy URL.
 *
 * @param storagePath - Path to the video in storage
 * @param supabase - Supabase client for DB lookup
 * @param userId - User ID to scope the query
 * @returns Proxy URL or empty string if not found
 */
export async function refreshVideoUrl(
  storagePath: string,
  supabase?: SupabaseClient<Database>,
  userId?: string
): Promise<string> {
  if (!supabase || !userId) {
    logger.warn('[TTV] refreshVideoUrl called without supabase/userId — cannot resolve proxy URL', {
      context: 'TTVService.refreshVideoUrl',
      metadata: { storagePath },
    });
    return '';
  }

  const job = await findJobByStoragePath(supabase, storagePath, userId);
  if (!job) {
    logger.warn('[TTV] No export job found for storagePath', {
      context: 'TTVService.refreshVideoUrl',
      metadata: { storagePath },
    });
    return '';
  }

  // Bare GDrive `fileId`. Client wraps via `<GDriveVideo>` to play through
  // a blob URL — no Railway egress.
  return resolveJobImageFileId(job) ?? '';
}

/**
 * Delete a video from storage.
 *
 * GDrive: user-owned files, intentionally not deleted (Story 1 decision).
 */
export async function deleteVideo(storagePath: string): Promise<void> {
  logger.info('[TTV] deleteVideo skipped — GDrive files are user-owned', {
    context: 'TTVService.deleteVideo',
    metadata: { storagePath },
  });
}

/**
 * Delete all videos for a book.
 *
 * GDrive: user-owned files, intentionally not deleted (Story 1 decision).
 */
export async function deleteAllVideosForBook(
  userId: string,
  bookId: string
): Promise<number> {
  logger.info('[TTV] deleteAllVideosForBook skipped — GDrive files are user-owned', {
    context: 'TTVService.deleteAllVideosForBook',
    metadata: { userId, bookId },
  });
  return 0;
}

/**
 * Delete all videos for a user (all books).
 *
 * GDrive: user-owned files, intentionally not deleted (Story 1 decision).
 */
export async function deleteAllVideosForUser(userId: string): Promise<number> {
  logger.info('[TTV] deleteAllVideosForUser skipped — GDrive files are user-owned', {
    context: 'TTVService.deleteAllVideosForUser',
    metadata: { userId },
  });
  return 0;
}

/**
 * Load moment image from storage and convert to base64.
 * Used to get reference image for image-to-video generation.
 *
 * Google Drive only: looks up the fileId from sys_jobs_export metadata.
 * Follows the same pattern as loadReferenceImage in referenceImageLoader.ts.
 *
 * @param supabaseClient - Supabase client (service-role)
 * @param storagePath - Permanent storage path (e.g. "userId/bookId/moments/momentId/timestamp.png")
 * @param bookId - The book ID (used for GDrive job lookup)
 * @param sectionId - The section ID (used for GDrive job lookup)
 * @param momentId - The moment ID (used for GDrive job lookup)
 * @param authToken - OAuth token for GDrive access (optional, required for GDrive)
 */
export async function loadMomentImage(
  supabaseClient: SupabaseClient<Database>,
  storagePath: string,
  bookId: string,
  sectionId: string,
  momentId: string,
  authToken?: string | null
): Promise<{ base64: string; mimeType: string }> {
  const { provider: storageProvider } = readStorageConfig();

  let imageData: Blob;

  if (storageProvider === 'google_drive') {
    // Google Drive: Query sys_jobs_export to get storageRef with fileId
    if (!authToken) {
      throw new TTVOperationError(
        'Auth token required for Google Drive storage',
        'STORAGE_ERROR'
      );
    }

    // Find the most recent COMPLETED section-image job for this moment
    const { data: jobs, error: jobError } = await supabaseClient
      .from('sys_jobs_export')
      .select('metadata')
      .eq('export_type', 'section-image')
      .eq('book_id', bookId)
      .eq('section_id', sectionId)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(100);

    if (jobError || !jobs || jobs.length === 0) {
      throw new TTVOperationError(
        `No completed section-image job found (book: ${bookId}, section: ${sectionId})`,
        'STORAGE_ERROR'
      );
    }

    // Filter by moment_id in metadata (can't use .contains() for nested JSONB)
    const momentJob = jobs.find((j) => {
      const meta = j.metadata as any;
      return meta?.image?.moment_id === momentId;
    });

    if (!momentJob) {
      throw new TTVOperationError(
        `No completed section-image job found for moment ID: ${momentId}`,
        'STORAGE_ERROR'
      );
    }

    const storageMeta = (momentJob.metadata as ExportJobMetadata)?.storage;
    if (!storageMeta || !storageMeta.id) {
      throw new TTVOperationError(
        `Moment image job has no storage reference (moment: ${momentId})`,
        'STORAGE_ERROR'
      );
    }

    // Download from Google Drive directly (not via proxy)
    const { google } = await import('googleapis');
    const oauth2Client = new google.auth.OAuth2();
    oauth2Client.setCredentials({ access_token: authToken });

    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    try {
      const response = await drive.files.get(
        {
          fileId: storageMeta.id,
          alt: 'media',
        },
        { responseType: 'arraybuffer' }
      );

      if (!response.data) {
        throw new Error('No data returned from Google Drive');
      }

      imageData = new Blob([response.data as ArrayBuffer]);

      logger.debug('[TTV] Loaded moment image from Google Drive', {
        context: 'loadMomentImage',
        metadata: { momentId, fileId: storageMeta.id, size: (response.data as ArrayBuffer).byteLength },
      });
    } catch (error: any) {
      throw new TTVOperationError(
        `Failed to download moment image from Google Drive: ${error.message || 'Unknown error'}`,
        'STORAGE_ERROR'
      );
    }
  } else {
    throw new TTVOperationError(
      `Unsupported storage provider: ${storageProvider}. Only google_drive is supported.`,
      'STORAGE_ERROR'
    );
  }

  const arrayBuffer = await imageData.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');

  const extension = storagePath.split('.').pop()?.toLowerCase();
  const mimeType = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : 'image/png';

  return { base64, mimeType };
}
