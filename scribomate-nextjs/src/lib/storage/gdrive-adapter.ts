// src/lib/storage/gdrive-adapter.ts

import { google } from 'googleapis';
import { Readable } from 'stream';
import { StorageAdapter, StorageReference, UploadOptions } from './types';
import { StorageAdapterConfig, readStorageConfig } from './config';
import { StorageAdapterError } from './errors';
import { ensureFolderStructure } from './gdrive-folder-manager';
import { logger } from '@/lib/logging';

/**
 * Google Drive Storage Adapter
 *
 * Implements StorageAdapter interface for Google Drive.
 * Uploads files to user's Google Drive using OAuth tokens.
 *
 * Configuration is injected via the constructor (see `StorageAdapterConfig`)
 * — the adapter does not read `process.env` directly. Use the factory in
 * `./index.ts` for normal app code; pass an explicit config in tests.
 */
export class GoogleDriveStorageAdapter implements StorageAdapter {
  private readonly config: StorageAdapterConfig;

  constructor(config?: StorageAdapterConfig) {
    this.config = config ?? readStorageConfig();
  }

  async uploadFile(
    file: Buffer | Blob | ReadableStream,
    options: UploadOptions
  ): Promise<StorageReference> {
    const { fileName, folder, mimeType, authToken } = options;

    if (!authToken) {
      throw new StorageAdapterError(
        'AUTH_REQUIRED',
        'Auth token required for Google Drive uploads',
        'google_drive'
      );
    }

    // Extract bookId from folder path
    // folder format: "user_id/book_id/subfolder"
    const folderParts = folder.split('/');
    if (folderParts.length < 2) {
      throw new StorageAdapterError(
        'INVALID_FILE',
        `Invalid folder format: ${folder}`,
        'google_drive'
      );
    }

    const userId = folderParts[0];
    const bookId = folderParts[1];
    const subfolder = folderParts.slice(2).join('/') || 'pdf'; // Default to pdf if no subfolder

    logger.debug('[GDriveAdapter] Uploading file', {
      context: 'StorageAdapter',
      metadata: { fileName, bookId, subfolder, mimeType },
    });

    try {
      // Setup Google Drive client
      const auth = new google.auth.OAuth2();
      auth.setCredentials({ access_token: authToken });
      const drive = google.drive({ version: 'v3', auth });

      // Ensure folder structure exists
      const folderId = await ensureFolderStructure(authToken, bookId, subfolder, userId);

      // Convert file to stream
      let fileStream: Readable;
      if (file instanceof Buffer) {
        fileStream = Readable.from(file);
      } else if (file instanceof Blob) {
        const buffer = Buffer.from(await file.arrayBuffer());
        fileStream = Readable.from(buffer);
      } else {
        // ReadableStream → Node Readable
        fileStream = Readable.from(file as any);
      }

      // Upload file to Google Drive
      const response = await drive.files.create({
        requestBody: {
          name: fileName,
          mimeType,
          parents: [folderId],
        },
        media: {
          mimeType,
          body: fileStream,
        },
        fields: 'id',
      });

      const fileId = response.data.id;

      if (!fileId) {
        throw new StorageAdapterError(
          'UPLOAD_FAILED',
          'No file ID returned from Google Drive',
          'google_drive'
        );
      }

      logger.info('[GDriveAdapter] Upload successful', {
        context: 'StorageAdapter',
        metadata: { fileId, fileName, bookId },
      });

      return {
        provider: 'google_drive',
        fileId,
        mimeType,
        uploadedAt: new Date().toISOString(),
      };
    } catch (error: any) {
      // Map Google API errors to StorageAdapterError
      if (error.code === 403) {
        const reason = error.errors?.[0]?.reason ?? '';
        if (reason === 'storageQuotaExceeded') {
          throw new StorageAdapterError('QUOTA_EXCEEDED', 'Google Drive storage quota exceeded', 'google_drive', error);
        }
        // All other 403s (insufficient scope, rate limit, etc.) — surface as upload failure
        // so the UI doesn't wrongly claim the Drive is full
        throw new StorageAdapterError(
          'UPLOAD_FAILED',
          `Google Drive access denied (${reason || 'forbidden'})`,
          'google_drive',
          error
        );
      }

      if (error.code === 401) {
        throw new StorageAdapterError(
          'AUTH_EXPIRED',
          'Google Drive authorization expired',
          'google_drive',
          error
        );
      }

      logger.error('[GDriveAdapter] Upload failed', {
        context: 'StorageAdapter',
        metadata: { fileName, bookId },
        error: String(error),
      });

      throw new StorageAdapterError(
        'UPLOAD_FAILED',
        `Google Drive upload failed: ${error.message}`,
        'google_drive',
        error
      );
    }
  }

  private assertGDriveRef(ref: StorageReference): asserts ref is Extract<StorageReference, { provider: 'google_drive' }> {
    if (ref.provider !== 'google_drive') {
      throw new StorageAdapterError(
        'INVALID_FILE',
        'Invalid storage reference for Google Drive adapter',
        'google_drive'
      );
    }
  }

  /**
   * For downloads, return the Google-Drive-direct URL.
   *
   * The user's browser session-cookie authenticates them as the file owner;
   * Google serves the file directly to the browser — no bytes flow through
   * Scribomate's infrastructure. This is the entire point of the storage
   * refactor (see `docs/STORAGE-ARCHITECTURE.md`).
   *
   * Edge case: user not logged into Google in this browser → Google shows
   * a login prompt instead of streaming the file. Acceptable trade-off vs.
   * routing every download byte through the app server.
   *
   * The caller is expected to respond with HTTP 302 to this URL.
   */
  async getDownloadUrl(ref: StorageReference): Promise<string> {
    this.assertGDriveRef(ref);
    return `https://drive.google.com/uc?id=${ref.fileId}&export=download`;
  }

  async deleteFile(
    ref: StorageReference,
    authToken?: string
  ): Promise<void> {
    if (ref.provider !== 'google_drive') {
      throw new StorageAdapterError(
        'INVALID_FILE',
        'Invalid storage reference for Google Drive adapter',
        'google_drive'
      );
    }

    if (!authToken) {
      throw new StorageAdapterError(
        'AUTH_REQUIRED',
        'Auth token required for Google Drive deletion',
        'google_drive'
      );
    }

    try {
      const auth = new google.auth.OAuth2();
      auth.setCredentials({ access_token: authToken });
      const drive = google.drive({ version: 'v3', auth });

      await drive.files.delete({ fileId: ref.fileId });

      logger.debug('[GDriveAdapter] Delete successful', {
        context: 'StorageAdapter',
        metadata: { fileId: ref.fileId },
      });
    } catch (error: any) {
      // File might not exist - log warning but don't throw
      if (error.code === 404) {
        logger.warn('[GDriveAdapter] Delete failed (file not found)', {
          context: 'StorageAdapter',
          metadata: { fileId: ref.fileId },
        });
        return;
      }

      logger.error('[GDriveAdapter] Delete failed', {
        context: 'StorageAdapter',
        metadata: { fileId: ref.fileId },
        error: String(error),
      });

      throw new StorageAdapterError(
        'DELETE_FAILED',
        `Google Drive deletion failed: ${error.message}`,
        'google_drive',
        error
      );
    }
  }

  async fileExists(
    ref: StorageReference,
    authToken?: string
  ): Promise<boolean> {
    if (ref.provider !== 'google_drive') return false;

    if (!authToken) return false;

    try {
      const auth = new google.auth.OAuth2();
      auth.setCredentials({ access_token: authToken });
      const drive = google.drive({ version: 'v3', auth });

      await drive.files.get({ fileId: ref.fileId, fields: 'id' });
      return true;
    } catch {
      return false;
    }
  }
}
