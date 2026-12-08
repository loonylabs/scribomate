/**
 * Single Book API
 *
 * GET /api/books/:bookId - Get single book
 * PUT /api/books/:bookId - Update book (title, bookData, uiState, worldId)
 *   NOTE: When bookData is provided, `book_data.illustration` is preserved
 *   from the DB version — it is never overwritten through this endpoint.
 *   Use the dedicated atomic /illustration endpoints to mutate illustration.
 * PATCH /api/books/:bookId - Atomic merge of book_data.book sub-fields (seo, thumbnails, etc.)
 * DELETE /api/books/:bookId - Delete book (with cascade delete of related entities)
 *
 * NOTE: worldId update supports on-demand world creation pattern.
 * Books from Story Spark/Whiteboard are created without worlds.
 * World is assigned when entering BookCreator via useEnsureBookWorld hook.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';
import { extractBookMetadata } from '@/lib/utils/bookMetadata';
import { errors, validateBody, successResponse } from '@/lib/api';
import { updateBookSchema } from '@/lib/api/schemas/books.schema';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // EGRESS OPTIMIZATION: Select only needed columns instead of *
    // Single book GET still needs full book_data for editor, but excludes ui_state and embeddings
    const { data: book, error } = await supabase.from('cnt_books')
      .select('id, user_id, world_id, series_id, title, book_data, is_active, version, created_at, last_modified_at')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (error || !book) {
      return errors.notFound('Book');
    }

    // Fetch whiteboard session info to determine origin
    const { data: whiteboardSession } = await supabase.from('sess_whiteboard')
      .select('session_data')
      .eq('book_id', bookId)
      .eq('user_id', user.id)
      .maybeSingle();

    // Merge whiteboard info into response
    // Use centralized metadata extraction
    const metadata = extractBookMetadata(book.book_data);
    const sessionData = (whiteboardSession?.session_data || {}) as Record<string, unknown>;

    const enhancedBook = {
      ...book,
      entry_strategy: sessionData.entryStrategy || null,
      creation_mode: metadata.creationMode || (whiteboardSession ? 'whiteboard' : null)
    };

    return successResponse({ book: enhancedBook });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Get book error', {
      context: 'api/books/[bookId].GET',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Validate request body with Zod
    const body = await request.json();
    const validation = validateBody(body, updateBookSchema);

    if (!validation.success) {
      return validation.response;
    }

    const { title, bookData, uiState, worldId, seriesId, status, sortOrder, tags } = validation.data;

    // Fetch current book to get version (and current book_data when needed for the
    // illustration-preservation guard below).
    const { data: currentBook } = await supabase.from('cnt_books')
      .select('version, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    // Build update object
    const updateData: Record<string, unknown> = {};
    if (title !== undefined) updateData.title = title;
    if (uiState !== undefined) updateData.ui_state = uiState;
    if (bookData !== undefined) {
      // Stale-snapshot guard.
      //
      // PUT bookData arrives from `ScribomateBookStorageContext._syncToServer`
      // carrying a snapshot of `dataRef.current` — which only contains keys
      // the client knew about at load-time. Any field written to `book_data`
      // by a server-side atomic merge AFTER the initial load (e.g. the
      // extract-context route writes `book.thumbnailContext`, the thumbnail
      // worker writes `book.thumbnails[]`, the agent pipeline writes
      // `_agent`) is invisible to the client and would be silently dropped
      // by a naive full-replace. Hence the merge below is "DB fills gaps":
      //
      //   - Top-level: incoming wins per key; DB-only keys preserved.
      //   - `book.*`:   same idea on the sub-level (incoming.book wins per
      //                 key; DB-only sub-keys preserved). This is what
      //                 protects `book.thumbnailContext`, `book.thumbnails`,
      //                 etc. from stale-snapshot wipes.
      //   - illustration: still hard-overwritten with the DB version (it has
      //                   dedicated atomic endpoints; the incoming snapshot
      //                   is never authoritative).
      //
      // Trade-off: clients can no longer "delete" a field by omitting it
      // from the PUT body. Audit (2026-04-26) confirmed all 8 `updateData`
      // call sites use spread-based mutation, so no caller relies on the
      // absent-deletes semantics. Explicit null is the way forward when
      // someone needs deletion.
      //
      // See R35 — the proper long-term fix is to migrate
      // ScribomateBookStorageContext to atomic PATCH endpoints, after which
      // this guard becomes unnecessary.
      const incomingBookData = bookData as Record<string, unknown>;
      const dbBookData = ((currentBook as { book_data?: Record<string, unknown> } | null)
        ?.book_data) ?? {};

      const merged: Record<string, unknown> = { ...dbBookData, ...incomingBookData };

      // book.* deep-merge — DB sub-keys fill gaps left by stale incoming snapshots.
      if (
        incomingBookData.book && typeof incomingBookData.book === 'object'
        && !Array.isArray(incomingBookData.book)
      ) {
        const dbBook = (dbBookData.book as Record<string, unknown> | undefined) ?? {};
        const incomingBook = incomingBookData.book as Record<string, unknown>;
        merged.book = { ...dbBook, ...incomingBook };
      }

      // illustration: hard DB-pin, regardless of incoming.
      const dbIllustration = dbBookData.illustration;
      const hadIncomingIllustration = 'illustration' in incomingBookData;
      if (dbIllustration !== undefined) {
        merged.illustration = dbIllustration;
      } else {
        delete merged.illustration;
      }
      if (hadIncomingIllustration) {
        logger.warn(
          'PUT bookData.illustration ignored — use atomic /illustration endpoints',
          {
            context: 'api/books/[bookId].PUT',
            metadata: { bookId, userId: user.id },
          }
        );
      }

      updateData.book_data = merged;
    }
    if (worldId !== undefined) updateData.world_id = worldId;
    if (seriesId !== undefined) updateData.series_id = seriesId;
    if (status !== undefined) updateData.status = status;
    if (sortOrder !== undefined) updateData.sort_order = sortOrder;
    if (tags !== undefined) updateData.tags = tags;

    if (currentBook) {
      updateData.version = currentBook.version + 1;
    }

    const { data: book, error } = await supabase.from('cnt_books')
      .update(updateData)
      .eq('id', bookId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error || !book) {
      logger.error('Failed to update book', {
        context: 'api/books/[bookId].PUT',
        error: error?.message,
      });
      return errors.internal('Failed to update book');
    }

    logger.info('Book updated', {
      context: 'api/books/[bookId].PUT',
      metadata: { bookId, userId: user.id },
    });

    return successResponse({ book });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Update book error', {
      context: 'api/books/[bookId].PUT',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

// Validation schema for PATCH — only book_data.book sub-fields
const bookSubFieldPatchSchema = z.object({
  book: z.record(z.string(), z.unknown()).optional(),
}).strict();

/**
 * PATCH - Atomically merge book_data.book sub-fields
 *
 * Reads fresh book_data from DB, merges only the provided book.* keys,
 * then writes back. All other top-level keys (illustration, concept, _agent, etc.)
 * are never touched, preventing the data-loss bug caused by full PUT overwrites.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    const body = await request.json();
    const validation = validateBody(body, bookSubFieldPatchSchema);

    if (!validation.success) {
      return validation.response;
    }

    const updates = validation.data;

    // Fetch fresh book_data from DB
    const { data: currentBook, error: fetchError } = await supabase
      .from('cnt_books')
      .select('book_data, version')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !currentBook) {
      return errors.notFound('Book');
    }

    const currentBookData = (currentBook as any).book_data || {};

    // Merge only book_data.book sub-fields
    let updatedBookData = currentBookData;

    if (updates.book) {
      const currentBookObj = (currentBookData.book as Record<string, unknown>) || {};
      updatedBookData = {
        ...currentBookData,
        book: {
          ...currentBookObj,
          ...updates.book,
        },
      };
    }

    const { error: updateError } = await supabase
      .from('cnt_books')
      .update({
        book_data: updatedBookData,
        version: ((currentBook as any).version || 0) + 1,
        last_modified_at: new Date().toISOString(),
      })
      .eq('id', bookId)
      .eq('user_id', user.id);

    if (updateError) {
      logger.error('Failed to patch book data', {
        context: 'api/books/[bookId].PATCH',
        error: updateError.message,
      });
      return errors.internal('Failed to update book');
    }

    logger.debug('Book data patched (atomic merge)', {
      context: 'api/books/[bookId].PATCH',
      metadata: {
        bookId,
        userId: user.id,
        mergedKeys: updates.book ? Object.keys(updates.book) : [],
      },
    });

    return successResponse({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Patch book data error', {
      context: 'api/books/[bookId].PATCH',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Verify book exists and belongs to user (explicit ownership check,
    // because RLS SELECT policy includes public books from other users)
    const { data: existing } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (!existing) {
      return errors.notFound('Book');
    }

    // Parse cascade options from request body (if provided)
    let cascadeOptions;
    try {
      const body = await request.json();
      cascadeOptions = body.cascadeOptions;
    } catch {
      // No body or invalid JSON - use default behavior
    }

    // Use EntityCascadeService with optional cascade options
    const result = cascadeOptions
      ? await EntityCascadeService.deleteBookWithOptions(bookId, user.id, cascadeOptions)
      : await EntityCascadeService.deleteBook(bookId, user.id);

    if (!result.success) {
      logger.error('Failed to delete book (cascade)', {
        context: 'api/books/[bookId].DELETE',
        metadata: { bookId, userId: user.id, errors: result.errors },
      });
      return errors.internal('Failed to delete book');
    }

    logger.info('Book deleted with cascade', {
      context: 'api/books/[bookId].DELETE',
      metadata: {
        bookId,
        userId: user.id,
        whiteboardSessionsDeleted: result.deleted.whiteboardSessions,
        cascadeOptions,
        cascaded: 'cascaded' in result ? result.cascaded : undefined,
      },
    });

    return NextResponse.json({
      success: true,
      deleted: result.deleted,
      cascaded: 'cascaded' in result ? result.cascaded : undefined,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Delete book error', {
      context: 'api/books/[bookId].DELETE',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
