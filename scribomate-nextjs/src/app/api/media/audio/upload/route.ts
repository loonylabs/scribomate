/**
 * POST /api/media/audio/upload
 *
 * Upload a user audio file to Google Drive storage.
 * Creates a sys_jobs_export record (directly as COMPLETED, 0 credits).
 *
 * Accepts multipart/form-data:
 *   - file: audio file (MP3, WAV, OGG, M4A; max 20MB)
 *   - scope: 'global' | 'book'
 *   - bookId: UUID (required if scope='book')
 *   - name: optional display name (max 100 chars)
 *   - durationSeconds: number (client-extracted, max 300s / 5min)
 *
 * Pattern: Mirrors /api/media/video/upload — same GDrive storage, same
 * sys_jobs_export record structure, same scope model.
 *
 * @since User Audio Library v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { google } from 'googleapis';
import { Readable } from 'stream';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { readStorageConfig } from '@/lib/storage/config';
import { gdriveReconnectRequiredFlat } from '@/lib/api/gdriveReconnectResponse';
import { createUserAudioMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import { ensureFolderStructure, ensureLibraryFolderStructure } from '@/lib/storage/gdrive-folder-manager';
import { uploadUserAudioSchema } from '@/lib/api/schemas/media.schemas';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { StorageReference } from '@/lib/storage';

// =============================================================================
// Constants
// =============================================================================

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB
const MAX_DURATION_SECONDS = 300; // 5 minutes
const ALLOWED_MIME_TYPES = new Set([
  'audio/mpeg',     // .mp3
  'audio/wav',      // .wav
  'audio/x-wav',    // .wav (alternative)
  'audio/ogg',      // .ogg
  'audio/mp4',      // .m4a
  'audio/x-m4a',    // .m4a (alternative)
  'audio/webm',     // .webm
]);
const LOG_PREFIX = '[AudioUpload]';

// =============================================================================
// Helpers
// =============================================================================

/** Derive file extension from MIME type */
function mimeToExtension(mimeType: string): string {
  const map: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/webm': 'webm',
  };
  return map[mimeType] || 'audio';
}

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user, supabase } = await requireAuthWithClient();

    // 2. Parse multipart form data
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const scopeRaw = formData.get('scope') as string | null;
    const bookIdRaw = formData.get('bookId') as string | null;
    const nameRaw = formData.get('name') as string | null;
    const durationRaw = formData.get('durationSeconds') as string | null;

    // 3. Validate file presence
    if (!file) {
      return NextResponse.json(
        { error: 'Missing required field: file' },
        { status: 400 },
      );
    }

    // 4. Validate file type
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: `Invalid file type: ${file.type}. Supported: MP3, WAV, OGG, M4A, WebM` },
        { status: 400 },
      );
    }

    // 5. Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File too large: ${(file.size / 1024 / 1024).toFixed(1)}MB. Maximum: 20MB` },
        { status: 400 },
      );
    }

    // 6. Validate form fields via Zod
    const durationSeconds = durationRaw ? parseFloat(durationRaw) : NaN;
    if (isNaN(durationSeconds)) {
      return NextResponse.json(
        { error: 'Missing or invalid durationSeconds' },
        { status: 400 },
      );
    }

    const fieldValidation = uploadUserAudioSchema.safeParse({
      scope: scopeRaw,
      bookId: bookIdRaw || undefined,
      name: nameRaw || undefined,
      durationSeconds,
    });

    if (!fieldValidation.success) {
      return NextResponse.json(
        { error: fieldValidation.error.issues[0].message },
        { status: 400 },
      );
    }

    const { scope, bookId, name } = fieldValidation.data;

    // 7. Validate duration limit
    if (durationSeconds > MAX_DURATION_SECONDS) {
      return NextResponse.json(
        { error: `Audio too long: ${durationSeconds.toFixed(1)}s. Maximum: ${MAX_DURATION_SECONDS}s` },
        { status: 400 },
      );
    }

    // 8. Verify book ownership (if per-book scope)
    const adminClient = getAdminClient();
    if (scope === 'book' && bookId) {
      const { data: book, error: bookError } = await adminClient
        .from('cnt_books')
        .select('id')
        .eq('id', bookId)
        .eq('user_id', user.id)
        .single();

      if (bookError || !book) {
        return NextResponse.json(
          { error: 'Book not found or access denied' },
          { status: 404 },
        );
      }
    }

    // 9. Resolve storage auth
    const { provider } = readStorageConfig();
    if (provider !== 'google_drive') {
      return NextResponse.json(
        { error: 'Audio upload requires Google Drive storage provider' },
        { status: 400 },
      );
    }

    const authToken = await getValidTokenWithLiveCheck(supabase, user.id, 'google');
    if (!authToken) {
      return gdriveReconnectRequiredFlat();
    }

    // 10. Upload to GDrive
    const displayName = name || file.name.replace(/\.[^/.]+$/, '');
    const ext = mimeToExtension(file.type);
    const fileName = `${randomUUID()}.${ext}`;

    let folderId: string;
    if (scope === 'global') {
      folderId = await ensureLibraryFolderStructure(authToken, 'uploads/audio', user.id);
    } else {
      folderId = await ensureFolderStructure(authToken, bookId!, 'uploads/audio', user.id);
    }

    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: authToken });
    const drive = google.drive({ version: 'v3', auth });

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileStream = Readable.from(buffer);

    const driveResponse = await drive.files.create({
      requestBody: {
        name: fileName,
        mimeType: file.type,
        parents: [folderId],
      },
      media: {
        mimeType: file.type,
        body: fileStream,
      },
      fields: 'id',
    });

    const fileId = driveResponse.data.id;
    if (!fileId) {
      return NextResponse.json(
        { error: 'Failed to upload file to Google Drive' },
        { status: 500 },
      );
    }

    const storageRef: StorageReference = {
      provider: 'google_drive',
      fileId,
      mimeType: file.type,
      uploadedAt: new Date().toISOString(),
    };

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000';
    const fileUrl = `${appUrl}/api/storage/proxy?id=${fileId}&provider=google_drive`;

    logger.info(`${LOG_PREFIX} File uploaded to GDrive`, {
      context: 'api.media.audio.upload',
      metadata: { fileId, scope, bookId, fileSize: file.size, duration: durationSeconds },
    });

    // 11. Create sys_jobs_export record (directly as COMPLETED)
    const now = new Date();

    let metadata = createUserAudioMetadata({
      name: displayName,
      duration_seconds: durationSeconds,
      format: ext,
      scope,
      original_filename: file.name,
    });
    metadata = setStorageRef(metadata, storageRef);

    const { data: job, error: jobError } = await adminClient
      .from('sys_jobs_export')
      .insert({
        user_id: user.id,
        book_id: scope === 'book' ? bookId! : null,
        export_type: 'user-audio',
        status: 'COMPLETED',
        started_at: now.toISOString(),
        completed_at: now.toISOString(),
        file_url: null, // file_url deprecated — buildFileUrl reads metadata.storage instead
        file_size_bytes: file.size,
        processing_duration_ms: 0,
        credits_deducted: 0,
        cost_dollars: 0,
        metadata: metadata as unknown as Json,
      })
      .select('id')
      .single();

    if (jobError) {
      logger.error(`${LOG_PREFIX} Failed to create job record`, {
        context: 'api.media.audio.upload',
        metadata: { scope, bookId, error: jobError.message },
      });
      return NextResponse.json(
        { error: 'Failed to create audio record' },
        { status: 500 },
      );
    }

    logger.info(`${LOG_PREFIX} Audio uploaded and persisted`, {
      context: 'api.media.audio.upload',
      metadata: { jobId: job.id, scope, bookId, displayName },
    });

    // 12. Return result
    return NextResponse.json({
      success: true,
      data: {
        jobId: job.id,
        fileUrl,
        name: displayName,
        scope,
        durationSeconds,
      },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'upload-audio',
      apiPath: 'api/media/audio/upload.POST',
    });
  }
}
