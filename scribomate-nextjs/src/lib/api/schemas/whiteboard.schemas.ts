/**
 * Whiteboard Zod Schemas
 *
 * Validation schemas for whiteboard-specific API routes (outside the generic
 * book routes). Keep schemas here so they do not cascade through the
 * `@/lib/api` barrel — import directly from this file.
 */

import { z } from 'zod';

export const renameEntityRequestSchema = z.object({
  bookId: z.string().uuid(),
  entityType: z.enum(['bookTitle', 'mainCharacter', 'supportingCharacter', 'setting']),
  oldName: z.string().min(1, 'oldName cannot be empty').max(200),
  newName: z.string().min(1, 'newName cannot be empty').max(200),
  /** Required when entityType === 'supportingCharacter'. Index into concept.supportingCharacters[]. */
  targetIndex: z.number().int().min(0).optional(),
  model: z.string().optional(),
}).refine((data) => data.oldName !== data.newName, {
  message: 'newName must differ from oldName',
  path: ['newName'],
});

export type RenameEntityRequestBody = z.infer<typeof renameEntityRequestSchema>;
