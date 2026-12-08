/**
 * Collection-related Zod Schemas
 *
 * Schemas for collection CRUD and item management operations.
 *
 * @module lib/api/schemas/collection
 * @since Plot Management - Collection System
 */

import { z } from 'zod';
import { uuidSchema } from './common.schema';

// =============================================================================
// Collection Schemas
// =============================================================================

/** Schema for POST /api/collections */
export const createCollectionSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title must be 200 characters or less'),
  description: z.string().max(2000).optional(),
  collectionType: z.enum(['sequential', 'thematic']).optional(),
});

export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;

/** Schema for PUT /api/collections/[collectionId] */
export const updateCollectionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  collectionType: z.enum(['sequential', 'thematic']).optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>;

// =============================================================================
// Collection Item Schemas
// =============================================================================

/** Schema for POST /api/collections/[collectionId]/items */
export const addCollectionItemsSchema = z.object({
  bookIds: z.array(uuidSchema).min(1, 'At least one book ID is required').max(50),
});

export type AddCollectionItemsInput = z.infer<typeof addCollectionItemsSchema>;
