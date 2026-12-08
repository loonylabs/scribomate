/**
 * Shared utility for loading reference images (characters, moments, etc.)
 * from storage as base64 — used as visual references for TTI generation.
 *
 * Google Drive only (Supabase storage was removed).
 * Used by section-image, character-image, thumbnail, and cover routes.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { readStorageConfig } from '@/lib/storage/config';
import { logger } from '@/lib/logging';

interface CacheEntry { base64: string; mimeType: string; timestamp: number; }

/**
 * In-memory LRU cache for reference images (per-process).
 *
 * Cache-Key is `${userId}:${gdriveFileId}` — user-scoped to prevent any cross-user
 * leak even if a request slips through book-ownership validation upstream. The
 * cache reads back base64 directly without re-validating the GDrive OAuth token,
 * so a global key would be unsafe.
 *
 * @internal Exported for testing only.
 */
export const IMAGE_CACHE = new Map<string, CacheEntry>();
const IMAGE_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes
const IMAGE_CACHE_MAX_SIZE = 50; // ~67 MB upper bound at avg 1.33 MB / entry

function imageCacheGet(key: string): CacheEntry | null {
  const entry = IMAGE_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp >= IMAGE_CACHE_TTL_MS) {
    IMAGE_CACHE.delete(key);
    return null;
  }
  // Refresh-on-use: move to end (newest) + bump timestamp
  IMAGE_CACHE.delete(key);
  entry.timestamp = Date.now();
  IMAGE_CACHE.set(key, entry);
  return entry;
}

function imageCacheSet(key: string, base64: string, mimeType: string): void {
  // Evict oldest if at capacity and key is new
  if (!IMAGE_CACHE.has(key) && IMAGE_CACHE.size >= IMAGE_CACHE_MAX_SIZE) {
    const oldestKey = IMAGE_CACHE.keys().next().value;
    if (oldestKey !== undefined) IMAGE_CACHE.delete(oldestKey);
  } else if (IMAGE_CACHE.has(key)) {
    // Move to end on overwrite
    IMAGE_CACHE.delete(key);
  }
  IMAGE_CACHE.set(key, { base64, mimeType, timestamp: Date.now() });
}

/** Current entry count — for the debug-memory endpoint. Never exposes contents. */
export function getImageCacheSize(): number {
  return IMAGE_CACHE.size;
}

/**
 * Image reference for TTI generation.
 * Matches the shape used by both section-image and thumbnail routes.
 */
export interface CharacterReference {
  id: string;
  name: string;
  description: string;
  storagePath: string;
  /** Whether this is a character portrait or a moment/scene image */
  type?: 'character' | 'moment';
}

/**
 * Load a reference image from storage and convert to base64.
 *
 * Google Drive only: looks up the fileId from sys_jobs_export metadata.
 *
 * @param supabase - Supabase client (user-scoped or service-role)
 * @param entityId - The character ID or moment ID
 * @param bookId - The book ID (used for GDrive job lookup)
 * @param storagePath - Permanent storage path (e.g. "userId/bookId/characters/charId.png")
 * @param authToken - OAuth token for GDrive access (optional, required for GDrive)
 * @param entityType - 'character' or 'moment' — determines GDrive export job lookup
 * @param userId - Owning user — scopes the in-memory cache key (defense-in-depth)
 */
export async function loadReferenceImage(
  supabase: SupabaseClient<Database>,
  entityId: string,
  bookId: string,
  storagePath: string,
  authToken: string | null | undefined,
  entityType: 'character' | 'moment',
  userId: string
): Promise<{ base64: string; mimeType: string }> {
  const { provider: storageProvider } = readStorageConfig();

  let imageData: Blob;
  let gdriveFileId: string | null = null;

  if (storageProvider === 'google_drive') {
    // Google Drive: Query sys_jobs_export to get storageRef with fileId
    if (!authToken) {
      throw new Error('Auth token required for Google Drive storage');
    }

    // Include variant export types so we can find the correct GDrive fileId
    // when the active image is a variant (e.g. character-image-variant)
    const exportTypes = entityType === 'moment'
      ? ['section-image', 'section-image-variant']
      : ['character-image', 'character-image-variant'];

    // Find COMPLETED image jobs for this book (base + variant types)
    const { data: jobs, error: jobError } = await supabase
      .from('sys_jobs_export')
      .select('id, export_type, metadata')
      .in('export_type', exportTypes)
      .eq('book_id', bookId)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(200);

    if (jobError || !jobs || jobs.length === 0) {
      throw new Error(`No completed image job found (book: ${bookId}, types: ${exportTypes.join(',')})`);
    }

    // Match by storage_path (most reliable — matches the exact image the caller wants)
    const matchedJob = jobs.find((j) => {
      const meta = j.metadata as any;
      return meta?.image?.storage_path === storagePath;
    });

    if (!matchedJob) {
      throw new Error(`No completed image job found for storage path: ${storagePath}`);
    }

    const storageMeta = (matchedJob.metadata as ExportJobMetadata)?.storage;
    if (!storageMeta || !storageMeta.id) {
      throw new Error(`Image job has no storage reference (${entityType}: ${entityId})`);
    }

    const isVariant = matchedJob.export_type.includes('variant');
    const variantOf = isVariant ? (matchedJob.metadata as any)?.image?.variant_of : undefined;
    logger.info('[referenceImageLoader] GDrive job matched', {
      context: 'loadReferenceImage',
      metadata: {
        entityId,
        entityType,
        jobId: matchedJob.id,
        exportType: matchedJob.export_type,
        isVariant,
        ...(variantOf && { variantOf }),
        gdriveFileId: storageMeta.id,
        requestedStoragePath: storagePath,
      },
    });

    gdriveFileId = storageMeta.id;

    // Check in-memory cache before hitting GDrive (avoids repeated downloads during multi-image generation)
    const cacheKey = `${userId}:${gdriveFileId}`;
    const cachedImage = imageCacheGet(cacheKey);
    if (cachedImage) {
      logger.debug('[referenceImageLoader] Cache hit', {
        context: 'loadReferenceImage',
        metadata: { entityId, entityType, gdriveFileId: storageMeta.id },
      });
      return { base64: cachedImage.base64, mimeType: cachedImage.mimeType };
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

      logger.debug('[referenceImageLoader] Loaded image from Google Drive', {
        context: 'loadReferenceImage',
        entityId,
        entityType,
        fileId: storageMeta.id,
        size: (response.data as ArrayBuffer).byteLength,
      });
    } catch (error: any) {
      throw new Error(`Failed to download ${entityType} image from Google Drive: ${error.message || 'Unknown error'}`);
    }
  } else {
    throw new Error(`Unsupported storage provider: ${storageProvider}. Only google_drive is supported.`);
  }

  const arrayBuffer = await imageData.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');

  const extension = storagePath.split('.').pop()?.toLowerCase();
  const mimeType = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : 'image/png';

  if (gdriveFileId) {
    imageCacheSet(`${userId}:${gdriveFileId}`, base64, mimeType);
  }

  return { base64, mimeType };
}

/**
 * Build an IMAGE REFERENCE header for Raw Mode prompts.
 *
 * Maps reference names to their image positions, accounting for
 * style reference images that occupy the first N positions.
 *
 * @param imageReferences - References with their names
 * @param styleRefCount - Number of style reference images before these images
 * @returns The header string, or empty string if no references
 */
export function buildCharacterRefHeader(
  imageReferences: CharacterReference[],
  styleRefCount: number
): string {
  if (imageReferences.length === 0) return '';

  const indexWords = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH'];
  const offset = styleRefCount;

  const mapping = imageReferences
    .map((ref, index) => {
      const adjustedIndex = index + offset;
      const indexWord = indexWords[adjustedIndex] || `reference image ${adjustedIndex + 1}`;
      return `- "${ref.name}" = ${indexWord} reference image`;
    })
    .join('\n');

  return `CHARACTER REFERENCE IMAGES:\n${mapping}`;
}
