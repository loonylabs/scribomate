// src/lib/storage/types.ts

/**
 * Storage provider types
 */
export type StorageProvider = 'supabase' | 'google_drive';

/**
 * Storage reference - discriminated union
 */
export type StorageReference =
  | {
      provider: 'supabase';
      bucket: string;
      path: string;              // e.g., "user_id/book_id/export.pdf"
      mimeType: string;
      uploadedAt: string;        // ISO timestamp
    }
  | {
      provider: 'google_drive';
      fileId: string;            // Google Drive File ID
      mimeType: string;
      uploadedAt: string;
    };

/**
 * Storage metadata for sys_jobs_export.metadata.storage
 */
export interface StorageMetadata {
  provider: StorageProvider;
  id: string;                    // bucket + path (Supabase) or fileId (GDrive)
  mimeType: string;
  uploadedAt: string;
  // Token storage (Story 3):
  _encryptedToken?: string;
  _encryptedRefreshToken?: string;
}

/**
 * Upload options
 */
export interface UploadOptions {
  fileName: string;
  folder: string;                // e.g., "pdf", "audio", "images/sections"
  mimeType: string;
  authToken?: string;            // Required for GDrive (Story 3)
}

/**
 * Storage Adapter Interface
 *
 * Two surfaces:
 * - `uploadFile` / `deleteFile` / `fileExists` — write-side primitives that
 *   shuttle bytes between the app and the storage provider.
 * - `getDownloadUrl` — read-side helper that returns a provider-direct
 *   URL (e.g. `drive.google.com/uc?id=…&export=download`) the user's
 *   browser fetches without traversing our infrastructure (zero Railway
 *   egress).
 *
 * **No streaming/view-URL methods** — historically we exposed
 * `getStreamUrl` / `getViewUrl` that returned auth-injecting proxy URLs
 * for `<audio>` / `<video>` / `<img>` consumption. Both have been removed
 * in the re-egress big-bang (2026-04). Client-side rendering now uses the
 * `MediaRef` pipeline (`buildMediaRef` + `useGDriveMedia` + the `<GDriveImage>`
 * / `<GDriveAudio>` / `<GDriveVideo>` components) which fetches blobs
 * directly from the provider via OAuth. Server-side internal callers
 * (Remotion render, audio merge, PDF generation) talk to
 * `/api/storage/internal-proxy` via `fetchInternalProxy(buildInternalProxyUrl(fileId))`.
 */
export interface StorageAdapter {
  /**
   * Upload a file to storage
   * @throws StorageAdapterError
   */
  uploadFile(
    file: Buffer | Blob | ReadableStream,
    options: UploadOptions
  ): Promise<StorageReference>;

  /**
   * URL for a user-initiated download (Save-as).
   *
   * Returns a provider-direct URL — the user's browser fetches the file
   * directly from the storage provider, bypassing our infrastructure
   * (no Railway ingress/egress). For Google Drive this is
   * `https://drive.google.com/uc?id=…&export=download`, which uses the
   * user's existing Google session cookie for auth.
   *
   * Callers should respond with HTTP 302 to this URL.
   */
  getDownloadUrl(ref: StorageReference): Promise<string>;

  /**
   * Delete a file from storage
   * @throws StorageAdapterError
   */
  deleteFile(
    ref: StorageReference,
    authToken?: string
  ): Promise<void>;

  /**
   * Check if a file exists
   */
  fileExists(
    ref: StorageReference,
    authToken?: string
  ): Promise<boolean>;
}

// Re-export config type so consumers can import from one place
export type { StorageAdapterConfig } from './config';
