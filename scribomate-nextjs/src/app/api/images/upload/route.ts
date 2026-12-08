/**
 * POST /api/images/upload
 *
 * Upload an image file for a moment (replaces or sets the base image).
 * Creates a sys_jobs_export record (directly as COMPLETED) and updates book_data.
 *
 * Accepts multipart/form-data:
 *   - file: image file (PNG, JPEG, WebP; max 10MB)
 *   - bookId: UUID
 *   - sectionId: UUID
 *   - momentId: UUID
 *
 * @since Image Upload Feature v1.0
 * @refactored R8 — uses createImageUploadRoute factory
 */

import { createImageUploadRoute } from '@/lib/api/image-upload-route.factory';

export const POST = createImageUploadRoute({
  routeName: 'upload-moment-image',
  exportType: 'section-image',
  requiredFields: ['sectionId', 'momentId'],
  getStoragePath: (userId, bookId, fields) =>
    `${userId}/${bookId}/moments/${fields.momentId}`,
  buildMetadata: (fields) => ({
    moment_id: fields.momentId,
    section_id: fields.sectionId,
  }),
  persistImage: (repo, bookId, fields, imageData) =>
    repo.updateMomentImage(bookId, fields.sectionId, fields.momentId, imageData),
});
