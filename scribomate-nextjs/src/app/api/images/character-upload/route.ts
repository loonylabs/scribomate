/**
 * POST /api/images/character-upload
 *
 * Upload an image file for a character (replaces or sets the character image).
 * Creates a sys_jobs_export record (directly as COMPLETED) and updates book_data.
 *
 * Accepts multipart/form-data:
 *   - file: image file (PNG, JPEG, WebP; max 10MB)
 *   - bookId: UUID
 *   - characterId: string
 *
 * @since Character Image Upload Feature v1.0
 * @refactored R8 — uses createImageUploadRoute factory
 */

import { createImageUploadRoute } from '@/lib/api/image-upload-route.factory';

export const POST = createImageUploadRoute({
  routeName: 'upload-character-image',
  exportType: 'character-image',
  requiredFields: ['characterId'],
  getStoragePath: (userId, bookId, fields) =>
    `${userId}/${bookId}/characters/${fields.characterId}`,
  buildMetadata: (fields) => ({
    character_id: fields.characterId,
  }),
  persistImage: (repo, bookId, fields, imageData) =>
    repo.updateCharacterImage(bookId, fields.characterId, imageData),
});
