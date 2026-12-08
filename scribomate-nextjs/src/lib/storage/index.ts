// src/lib/storage/index.ts

import { StorageAdapter, StorageProvider } from './types';
import { GoogleDriveStorageAdapter } from './gdrive-adapter';
import { readStorageConfig } from './config';

// Singleton instance
let gdriveAdapter: GoogleDriveStorageAdapter | null = null;

/**
 * Get storage adapter for the specified provider.
 *
 * Only Google Drive is supported. Supabase export storage was removed (GDS02).
 *
 * The adapter is constructed once with config injected from `readStorageConfig()`
 * — the adapter never reads `process.env` directly.
 *
 * @param providerOverride - Provider of an existing stored ref (may be a legacy
 *   `'supabase'` ref, which throws). Default: `readStorageConfig().provider`.
 * @returns StorageAdapter instance
 * @throws StorageConfigError when the env names a removed/unknown provider
 */
export function getStorageProvider(
  providerOverride?: StorageProvider
): StorageAdapter {
  const provider: StorageProvider = providerOverride || readStorageConfig().provider;

  if (provider === 'google_drive') {
    if (!gdriveAdapter) {
      gdriveAdapter = new GoogleDriveStorageAdapter(readStorageConfig());
    }
    return gdriveAdapter;
  }

  throw new Error(
    `Storage provider "${provider}" is not supported. ` +
    `Supabase export storage was removed — use Google Drive.`
  );
}

/**
 * Reset singleton instances (for testing)
 */
export function resetStorageProviders(): void {
  gdriveAdapter = null;
}

// Re-export types
export * from './types';
export * from './errors';
export * from './token-encryption';
export * from './retry-logic';
export * from './config';
export * from './cachePolicy.config';
