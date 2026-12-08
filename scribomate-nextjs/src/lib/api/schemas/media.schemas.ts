/**
 * Zod schemas for media upload endpoints
 *
 * @since User Video Library v1.0
 */

import { z } from 'zod';

/**
 * Schema for user video upload form data fields (excluding the file itself)
 *
 * The file is validated separately via MIME type and size checks.
 * This schema validates the JSON fields sent alongside the file.
 */
export const uploadUserVideoSchema = z.object({
  scope: z.enum(['global', 'book']),
  bookId: z.string().uuid().optional(),
  name: z.string().max(100).optional(),
  durationSeconds: z.number().min(0).max(60),
}).refine(
  (data) => data.scope === 'global' || !!data.bookId,
  { message: 'bookId is required when scope is "book"' }
);

export type UploadUserVideoInput = z.infer<typeof uploadUserVideoSchema>;

/**
 * Schema for user audio upload form data fields (excluding the file itself)
 *
 * The file is validated separately via MIME type and size checks.
 * This schema validates the JSON fields sent alongside the file.
 */
export const uploadUserAudioSchema = z.object({
  scope: z.enum(['global', 'book']),
  bookId: z.string().uuid().optional(),
  name: z.string().max(100).optional(),
  durationSeconds: z.number().min(0).max(300),
}).refine(
  (data) => data.scope === 'global' || !!data.bookId,
  { message: 'bookId is required when scope is "book"' }
);

export type UploadUserAudioInput = z.infer<typeof uploadUserAudioSchema>;

/**
 * Schema for renaming a user-uploaded media file (audio or video).
 */
export const renameMediaSchema = z.object({
  jobId: z.string().uuid(),
  name: z.string().min(1).max(100),
});

export type RenameMediaInput = z.infer<typeof renameMediaSchema>;
