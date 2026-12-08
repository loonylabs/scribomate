/**
 * Book-related Zod Schemas
 *
 * Schemas for book CRUD operations.
 *
 * @module lib/api/schemas/books
 */

import { z } from 'zod';
import { uuidSchema } from './common.schema';

// =============================================================================
// Book Status Schema
// =============================================================================

/** Book lifecycle status: idea → in_progress → completed → published */
export const bookStatusSchema = z.enum(['idea', 'in_progress', 'completed', 'published']);
export type BookStatus = z.infer<typeof bookStatusSchema>;

// =============================================================================
// Book Tags Schema
// =============================================================================

/** Max 10 tags per book, each max 50 chars, lowercased and deduplicated */
export const bookTagsSchema = z
  .array(
    z.string()
      .trim()
      .toLowerCase()
      .min(1, 'Tag cannot be empty')
      .max(50, 'Tag must be 50 characters or less')
  )
  .max(10, 'Maximum 10 tags allowed')
  .transform((tags) => [...new Set(tags)]);

// =============================================================================
// JSON Blob Schema
// =============================================================================

/** Max JSON blob size (~1MB) to prevent DoS via memory exhaustion */
const MAX_JSON_BLOB_SIZE = 1_000_000;

/**
 * Schema for JSON blob fields (bookData, uiState)
 * Accepts any object structure but limits total size.
 */
const jsonBlobSchema = z
  .record(z.string(), z.unknown())
  .refine(
    (val) => JSON.stringify(val).length <= MAX_JSON_BLOB_SIZE,
    { message: `Data exceeds maximum size of ${MAX_JSON_BLOB_SIZE} bytes` }
  );

// =============================================================================
// Create Book Schema
// =============================================================================

/**
 * Schema for POST /api/books
 *
 * Creates a new book. Title is required, everything else is optional.
 */
export const createBookSchema = z.object({
  /** Book title (required, 1-200 chars) */
  title: z.string().min(1, 'Title is required').max(200, 'Title must be 200 characters or less'),

  /** Book data (JSON blob, optional) */
  bookData: jsonBlobSchema.optional(),

  /** UI state (JSON blob, optional) */
  uiState: jsonBlobSchema.optional(),

  /** World ID to associate with (optional, auto-created if not provided) */
  worldId: uuidSchema.optional(),

  /** Lifecycle status (optional, defaults to 'in_progress' for backward compat) */
  status: bookStatusSchema.optional(),

  /** User-defined tags for categorization */
  tags: bookTagsSchema.optional(),
});

export type CreateBookInput = z.infer<typeof createBookSchema>;

// =============================================================================
// Update Book Schema
// =============================================================================

/**
 * Base schema for update fields (all optional)
 */
const updateBookBaseSchema = z.object({
  /** Book title (1-200 chars) */
  title: z.string().min(1, 'Title cannot be empty').max(200, 'Title must be 200 characters or less').optional(),

  /** Book data (JSON blob) */
  bookData: jsonBlobSchema.optional(),

  /** UI state (JSON blob) */
  uiState: jsonBlobSchema.optional(),

  /** World ID to associate with (for on-demand world creation) */
  worldId: uuidSchema.optional(),

  /** Series ID to associate with (for series integration) @since BS02 */
  seriesId: uuidSchema.optional(),

  /** Lifecycle status */
  status: bookStatusSchema.optional(),

  /** Sort order for drag-and-drop priority */
  sortOrder: z.number().int().min(0).optional(),

  /** User-defined tags for categorization */
  tags: bookTagsSchema.optional(),
});

/**
 * Schema for PUT /api/books/[bookId]
 *
 * All fields are optional, but at least one must be provided.
 * Uses passthrough() to preserve fields during validation.
 */
export const updateBookSchema = updateBookBaseSchema
  .passthrough()
  .refine(
    (data) => {
      // Check if any of the expected fields are present
      const hasTitle = data.title !== undefined;
      const hasBookData = data.bookData !== undefined;
      const hasUiState = data.uiState !== undefined;
      const hasWorldId = data.worldId !== undefined;
      const hasSeriesId = data.seriesId !== undefined;
      const hasStatus = data.status !== undefined;
      const hasSortOrder = data.sortOrder !== undefined;
      const hasTags = data.tags !== undefined;
      return hasTitle || hasBookData || hasUiState || hasWorldId || hasSeriesId || hasStatus || hasSortOrder || hasTags;
    },
    {
      message: 'At least one field must be provided for update',
    }
  );

export type UpdateBookInput = z.infer<typeof updateBookBaseSchema>;

// =============================================================================
// Reorder Books Schema
// =============================================================================

/**
 * Schema for PUT /api/books/reorder
 *
 * Batch update sort_order for multiple books (after drag-and-drop).
 */
export const reorderBooksSchema = z.object({
  items: z.array(z.object({
    id: uuidSchema,
    sort_order: z.number().int().min(0),
  })).min(1).max(2000),
});

export type ReorderBooksInput = z.infer<typeof reorderBooksSchema>;
