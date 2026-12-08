/**
 * Download a file referenced by a StorageReference on behalf of the admin.
 *
 * Supports both backends declared on the `StorageReference` union:
 * - `google_drive` → needs the owner's OAuth token: the file lives in the
 *   owner's Drive, so the server reads it on the owner's behalf. This is a
 *   deliberate, admin-only secondary use of the stored token, limited to the
 *   flow described below.
 * - `supabase` (legacy) → admin service-role client downloads directly
 *
 * Used by the Channel Cover Picker (Story ch02) to snapshot a user's
 * already-generated thumbnail into the platform-controlled public bucket.
 *
 * @since Story ch02 channel-cover-picker
 */

import { google } from 'googleapis';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { StorageReference } from './types';
import { StorageAdapterError } from './errors';
import { getValidToken } from '@/lib/services/oauth/oauthTokenStorage.service';
import { logger } from '@/lib/logging';

export interface DownloadedFile {
  buffer: Buffer;
  mimeType: string;
  byteLength: number;
}

export interface DownloadContext {
  /** Service-role admin client — used for Supabase-backed refs + token lookup. */
  adminClient: SupabaseClient<Database>;
  /** User id of the book / asset owner. Required for GDrive-backed refs. */
  ownerUserId: string;
  /**
   * Maximum allowed file size in bytes. Checked against the provider-reported
   * file size *before* downloading the bytes, so a 2 GB file does not OOM the
   * Node process on a memory-constrained runtime (hosted containers often
   * have 512 MB–1 GB). Mandatory to keep every caller explicit.
   */
  maxBytes: number;
}

/**
 * Download the raw bytes + mime type of a stored asset.
 *
 * Throws {@link StorageAdapterError} with a descriptive code on failure.
 * Callers are expected to translate the error into an HTTP response (403 for
 * auth / token problems, 404 for missing files, 500 otherwise).
 */
export async function downloadFromStorageRef(
  ref: StorageReference,
  ctx: DownloadContext,
): Promise<DownloadedFile> {
  if (ref.provider === 'google_drive') {
    return downloadFromGoogleDrive(ref, ctx);
  }
  return downloadFromSupabase(ref, ctx);
}

async function downloadFromGoogleDrive(
  ref: Extract<StorageReference, { provider: 'google_drive' }>,
  { adminClient, ownerUserId, maxBytes }: DownloadContext,
): Promise<DownloadedFile> {
  const token = await getValidToken(adminClient, ownerUserId, 'google');
  if (!token) {
    throw new StorageAdapterError(
      'AUTH_REQUIRED',
      "Owner's Google Drive token is missing or revoked",
      'google_drive',
    );
  }

  try {
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: token });
    const drive = google.drive({ version: 'v3', auth });

    const metadata = await drive.files.get({
      fileId: ref.fileId,
      fields: 'mimeType, size',
    });

    // Guard against OOM: Google Drive reports size as a decimal string.
    // If absent, we fall through and rely on the post-download check, but
    // in practice GDrive always returns `size` for binary blobs.
    const reportedSize =
      typeof metadata.data.size === 'string' ? Number.parseInt(metadata.data.size, 10) : NaN;
    if (Number.isFinite(reportedSize) && reportedSize > maxBytes) {
      throw new StorageAdapterError(
        'QUOTA_EXCEEDED',
        `Source thumbnail exceeds ${maxBytes} byte limit (reported ${reportedSize})`,
        'google_drive',
      );
    }

    const response = await drive.files.get(
      { fileId: ref.fileId, alt: 'media' },
      { responseType: 'arraybuffer' },
    );

    const buffer = Buffer.from(response.data as ArrayBuffer);

    // Second line of defense: even if GDrive under-reported, the concrete
    // buffer must respect the limit.
    if (buffer.byteLength > maxBytes) {
      throw new StorageAdapterError(
        'QUOTA_EXCEEDED',
        `Downloaded file exceeds ${maxBytes} byte limit (${buffer.byteLength})`,
        'google_drive',
      );
    }

    const mimeType = (metadata.data.mimeType as string | undefined) || ref.mimeType;

    return { buffer, mimeType, byteLength: buffer.byteLength };
  } catch (error: unknown) {
    const err = error as { code?: number; status?: number; message?: string };
    if (err?.code === 404 || err?.status === 404) {
      throw new StorageAdapterError(
        'FILE_NOT_FOUND',
        'Thumbnail file not found in Google Drive',
        'google_drive',
        error,
      );
    }
    logger.error('[downloadFromStorageRef] Google Drive download failed', {
      context: 'StorageAdapter',
      metadata: { fileId: ref.fileId, ownerUserId },
      error: String(error),
    });
    throw new StorageAdapterError(
      'DOWNLOAD_FAILED',
      `Google Drive download failed: ${err?.message ?? 'unknown'}`,
      'google_drive',
      error,
    );
  }
}

async function downloadFromSupabase(
  ref: Extract<StorageReference, { provider: 'supabase' }>,
  { adminClient, maxBytes }: DownloadContext,
): Promise<DownloadedFile> {
  const { data, error } = await adminClient.storage.from(ref.bucket).download(ref.path);
  if (error || !data) {
    if (error?.message?.toLowerCase().includes('not found')) {
      throw new StorageAdapterError(
        'FILE_NOT_FOUND',
        'Thumbnail file not found in Supabase bucket',
        'supabase',
        error,
      );
    }
    throw new StorageAdapterError(
      'DOWNLOAD_FAILED',
      `Supabase download failed: ${error?.message ?? 'unknown'}`,
      'supabase',
      error,
    );
  }

  // Reject over-large blobs before converting to Buffer to keep memory bounded.
  if (data.size > maxBytes) {
    throw new StorageAdapterError(
      'QUOTA_EXCEEDED',
      `Source blob exceeds ${maxBytes} byte limit (${data.size})`,
      'supabase',
    );
  }

  const buffer = Buffer.from(await data.arrayBuffer());
  return {
    buffer,
    mimeType: data.type || ref.mimeType,
    byteLength: buffer.byteLength,
  };
}
