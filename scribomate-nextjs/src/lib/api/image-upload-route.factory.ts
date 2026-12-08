/**
 * Image Upload Route Factory
 *
 * Creates standardized POST handlers for image upload routes (moments, characters, etc.).
 * Encapsulates shared logic: auth, file validation, book ownership, storage upload,
 * sys_jobs_export record creation, and book_data persistence.
 *
 * @example
 * export const POST = createImageUploadRoute({
 *   routeName: 'upload-moment-image',
 *   exportType: 'section-image',
 *   requiredFields: ['sectionId', 'momentId'],
 *   getStoragePath: (userId, bookId, fields) => `${userId}/${bookId}/moments/${fields.momentId}`,
 *   buildMetadata: (fields) => ({ moment_id: fields.momentId, section_id: fields.sectionId }),
 *   persistImage: (repo, bookId, fields, imageData) =>
 *     repo.updateMomentImage(bookId, fields.sectionId, fields.momentId, imageData),
 * });
 *
 * @since R8 Image Upload Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { getStorageProvider } from '@/lib/storage';
import { readStorageConfig } from '@/lib/storage/config';
import { gdriveReconnectRequiredFlat } from '@/lib/api/gdriveReconnectResponse';
import { createImageMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { createBookDataRepository, type BookDataRepository } from '@/repositories/book-data.repository';
// EXPORT_CONFIG import removed — no expiration (GDS01)
import type { ExportType } from '@/lib/config/exports.config';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';

// =============================================================================
// Constants
// =============================================================================

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

// =============================================================================
// Types
// =============================================================================

/** Image data written to book_data via BookDataRepository */
export interface UploadedImageData {
  storagePath: string;
  imageUrl: string;
  prompt: string;
  generatedAt: string;
}

/** Configuration for an image upload route */
export interface ImageUploadRouteConfig {
  /** Route name for logging and error context (e.g., 'upload-moment-image') */
  routeName: string;

  /** Export type for the sys_jobs_export record */
  exportType: ExportType;

  /** Additional form field names required besides 'file' and 'bookId' */
  requiredFields: string[];

  /** Build storage path from user/book/fields */
  getStoragePath: (userId: string, bookId: string, fields: Record<string, string>) => string;

  /** Build metadata fields specific to this upload type (e.g., moment_id, character_id) */
  buildMetadata: (fields: Record<string, string>) => Record<string, string | undefined>;

  /** Persist the uploaded image to book_data */
  persistImage: (
    repo: BookDataRepository,
    bookId: string,
    fields: Record<string, string>,
    imageData: UploadedImageData
  ) => Promise<void>;
}

// =============================================================================
// Factory
// =============================================================================

/**
 * Creates a POST handler for image upload routes.
 *
 * Flow: Auth → Parse FormData → Validate → Book ownership → Storage upload → Job record → Persist → Response
 */
export function createImageUploadRoute(config: ImageUploadRouteConfig) {
  const { routeName, exportType, requiredFields, getStoragePath, buildMetadata, persistImage } = config;
  const allRequiredFields = ['file', 'bookId', ...requiredFields];
  const apiPath = `api/images/${routeName}.POST`;

  return async function POST(request: NextRequest) {
    try {
      // 1. Authenticate
      const { user, supabase } = await requireAuthWithClient();

      // 2. Parse multipart form data
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      const bookId = formData.get('bookId') as string | null;

      // Extract additional required fields
      const fields: Record<string, string | null> = {};
      for (const fieldName of requiredFields) {
        fields[fieldName] = formData.get(fieldName) as string | null;
      }

      // 3. Validate required fields
      const missingFields = allRequiredFields.filter((name) => {
        if (name === 'file') return !file;
        if (name === 'bookId') return !bookId;
        return !fields[name];
      });

      if (missingFields.length > 0) {
        return NextResponse.json(
          { error: `Missing required fields: ${missingFields.join(', ')}` },
          { status: 400 }
        );
      }

      // After validation, we know all fields are non-null
      const validatedFields = fields as Record<string, string>;
      const validatedBookId = bookId!;

      // 4. Validate file type
      if (!ALLOWED_MIME_TYPES.includes(file!.type)) {
        return NextResponse.json(
          { error: `Invalid file type: ${file!.type}. Allowed: PNG, JPEG, WebP` },
          { status: 400 }
        );
      }

      // 5. Validate file size
      if (file!.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: `File too large: ${(file!.size / 1024 / 1024).toFixed(1)}MB. Maximum: 10MB` },
          { status: 400 }
        );
      }

      // 6. Verify book ownership
      const adminClient = getAdminClient();
      const { data: book, error: bookError } = await adminClient
        .from('cnt_books')
        .select('id')
        .eq('id', validatedBookId)
        .eq('user_id', user.id)
        .single();

      if (bookError || !book) {
        return NextResponse.json(
          { error: 'Book not found or access denied' },
          { status: 404 }
        );
      }

      // 7. Resolve storage auth (Google Drive needs OAuth token)
      const { provider } = readStorageConfig();
      let authToken: string | undefined;

      if (provider === 'google_drive') {
        const token = await getValidTokenWithLiveCheck(supabase, user.id, 'google');
        if (!token) {
          return gdriveReconnectRequiredFlat();
        }
        authToken = token;
      }

      // 8. Upload to storage
      const ext = MIME_TO_EXT[file!.type] || 'png';
      const storagePath = getStoragePath(user.id, validatedBookId, validatedFields);
      const fullStoragePath = `${storagePath}.${ext}`;
      const buffer = Buffer.from(await file!.arrayBuffer());

      // Derive folder and fileName from storagePath
      const lastSlash = storagePath.lastIndexOf('/');
      const folder = storagePath.substring(0, lastSlash);
      const baseName = storagePath.substring(lastSlash + 1);

      const adapter = getStorageProvider(provider);
      const storageRef = await adapter.uploadFile(buffer, {
        fileName: `${baseName}.${ext}`,
        folder,
        mimeType: file!.type,
        authToken,
      });

      // Persist the bare GDrive `fileId` as `imageUrl` — `<GDriveImage>`
      // accepts it via `mediaRefFromProxyUrl` and resolves a blob URL at
      // render time. No Railway-proxy URL leaks into `book_data`.
      const signedUrl = storageRef.provider === 'google_drive' ? storageRef.fileId : '';

      logger.info(`[${routeName}] File uploaded to storage`, {
        context: `api.images.${routeName}`,
        metadata: { bookId: validatedBookId, ...validatedFields, fileSize: file!.size, mimeType: file!.type },
      });

      // 9. Create sys_jobs_export record (directly as COMPLETED)
      const now = new Date();

      const metadataFields = buildMetadata(validatedFields);
      let metadata = createImageMetadata({
        format: ext,
        prompt: 'User upload',
        model: 'user-upload',
        storage_path: fullStoragePath,
        source: 'upload',
        ...metadataFields,
      });
      metadata = setStorageRef(metadata, storageRef);

      const { data: job, error: jobError } = await adminClient
        .from('sys_jobs_export')
        .insert({
          user_id: user.id,
          book_id: validatedBookId,
          export_type: exportType,
          status: 'COMPLETED',
          started_at: now.toISOString(),
          completed_at: now.toISOString(),
          file_url: null, // file_url deprecated — buildFileUrl reads metadata.storage instead
          file_size_bytes: file!.size,
          processing_duration_ms: 0,
          credits_deducted: 0,
          cost_dollars: 0,
          metadata: metadata as unknown as Json,
        })
        .select('id')
        .single();

      if (jobError) {
        logger.error(`[${routeName}] Failed to create job record`, {
          context: `api.images.${routeName}`,
          metadata: { bookId: validatedBookId, ...validatedFields, error: jobError.message },
        });
        return NextResponse.json(
          { error: 'Failed to create image record' },
          { status: 500 }
        );
      }

      // 10. Update book_data (server-side authoritative write)
      const bookDataRepo = createBookDataRepository(adminClient);
      const imageData: UploadedImageData = {
        storagePath: fullStoragePath,
        imageUrl: signedUrl,
        prompt: 'User upload',
        generatedAt: now.toISOString(),
      };
      await persistImage(bookDataRepo, validatedBookId, validatedFields, imageData);

      logger.info(`[${routeName}] Image uploaded and persisted`, {
        context: `api.images.${routeName}`,
        metadata: { bookId: validatedBookId, ...validatedFields, jobId: job.id },
      });

      // 11. Return result
      return NextResponse.json({
        success: true,
        data: {
          jobId: job.id,
          storagePath: fullStoragePath,
          imageUrl: signedUrl,
          generatedAt: now.toISOString(),
        },
      });
    } catch (error) {
      return handleAPIError(error, {
        routeName,
        apiPath,
      });
    }
  };
}
