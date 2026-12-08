// src/lib/services/exports/storageMetadataHelpers.ts

import type { StorageReference, StorageMetadata } from '@/lib/storage';
import type { ExportJobMetadata } from './exportJobMetadata.types';

/**
 * Get storage reference from export job metadata
 *
 * @param metadata - Export job metadata
 * @returns StorageReference or null if not present
 *
 * @example
 * // Prefer the higher-level helper:
 * const url = await buildFileUrl(job, 'view');
 * // Direct adapter use (low-level):
 * const ref = getStorageRef(job.metadata);
 * if (ref) {
 *   const url = await adapter.getViewUrl(ref);
 * }
 */
export function getStorageRef(
  metadata: ExportJobMetadata | null | undefined
): StorageReference | null {
  if (!metadata || !('storage' in metadata) || !metadata.storage) return null;

  const { provider, id, mimeType, uploadedAt } = metadata.storage;

  if (provider === 'supabase') {
    // Parse id: "bucket/path" → { bucket, path }
    const [bucket, ...pathParts] = id.split('/');
    const path = pathParts.join('/');

    return {
      provider: 'supabase',
      bucket,
      path,
      mimeType,
      uploadedAt,
    };
  }

  if (provider === 'google_drive') {
    return {
      provider: 'google_drive',
      fileId: id,
      mimeType,
      uploadedAt,
    };
  }

  return null;
}

/**
 * Set storage reference in export job metadata
 *
 * @param metadata - Existing metadata (or empty object)
 * @param ref - Storage reference to set
 * @returns Updated metadata
 *
 * @example
 * const ref = await adapter.uploadFile(file, options);
 * const updatedMetadata = setStorageRef(job.metadata || {}, ref);
 * await markJobCompleted(jobId, { metadata: updatedMetadata });
 */
export function setStorageRef<T extends ExportJobMetadata>(
  metadata: T,
  ref: StorageReference
): T {
  let storageMetadata: StorageMetadata;

  if (ref.provider === 'supabase') {
    storageMetadata = {
      provider: 'supabase',
      id: `${ref.bucket}/${ref.path}`,
      mimeType: ref.mimeType,
      uploadedAt: ref.uploadedAt,
    };
  } else {
    storageMetadata = {
      provider: 'google_drive',
      id: ref.fileId,
      mimeType: ref.mimeType,
      uploadedAt: ref.uploadedAt,
    };
  }

  return {
    ...metadata,
    storage: {
      ...metadata.storage, // ✅ Preserve existing fields (tokens!)
      ...storageMetadata,  // Add new fields
    },
  };
}

/**
 * Get storage provider from metadata
 *
 * @param metadata - Export job metadata
 * @returns Provider name or null
 */
export function getStorageProvider(
  metadata: ExportJobMetadata | null | undefined
): 'supabase' | 'google_drive' | null {
  if (!metadata || !('storage' in metadata) || !metadata.storage) return null;
  return metadata.storage.provider ?? null;
}

/**
 * Set encrypted tokens in storage metadata (Story 3)
 *
 * @param metadata - Export job metadata (must have storage key)
 * @param encryptedToken - Encrypted access token
 * @param encryptedRefreshToken - Encrypted refresh token
 * @returns Updated metadata
 */
export function setStorageTokens(
  metadata: ExportJobMetadata,
  encryptedToken: string,
  encryptedRefreshToken: string
): ExportJobMetadata {
  // Preserve existing storage fields (provider, id, etc.) and add tokens
  const existingStorage: Partial<StorageMetadata> = metadata.storage || {};

  return {
    ...metadata,
    storage: {
      ...existingStorage,
      _encryptedToken: encryptedToken,
      _encryptedRefreshToken: encryptedRefreshToken,
    } as StorageMetadata,
  };
}

/**
 * Get encrypted tokens from storage metadata (Story 3)
 *
 * @param metadata - Export job metadata
 * @returns Tokens or null
 */
export function getStorageTokens(
  metadata: ExportJobMetadata | null | undefined
): { token: string; refreshToken: string } | null {
  if (
    !metadata ||
    !('storage' in metadata) ||
    !metadata.storage ||
    !metadata.storage._encryptedToken ||
    !metadata.storage._encryptedRefreshToken
  ) {
    return null;
  }

  return {
    token: metadata.storage._encryptedToken,
    refreshToken: metadata.storage._encryptedRefreshToken,
  };
}
