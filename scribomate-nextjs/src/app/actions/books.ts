'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';

// =============================================================================
// Types
// =============================================================================

export interface BookSummary {
  id: string;
  title: string;
  is_active: boolean;
  created_at: string;
  last_modified_at: string;
  version: number;
  book_type: string | null;
  entry_strategy: string | null;
  whiteboard_complete: boolean;
}

export interface Book {
  id: string;
  user_id: string;
  title: string;
  book_data: Record<string, unknown> | null;
  ui_state: Record<string, unknown> | null;
  is_active: boolean | null;
  version: number;
  created_at: string;
  last_modified_at: string;
}

export interface CreateBookInput {
  title: string;
  bookData?: Record<string, unknown>;
  uiState?: Record<string, unknown>;
}

export interface UpdateBookInput {
  title?: string;
  bookData?: Record<string, unknown>;
  uiState?: Record<string, unknown>;
}

// =============================================================================
// Server Actions
// =============================================================================

/**
 * List all books for authenticated user (summary with metadata)
 */
export async function listBooks(): Promise<{ books: BookSummary[] }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  const { data: books, error } = await supabase.from('cnt_books')
    .select('id, title, is_active, created_at, last_modified_at, version, book_data')
    .eq('user_id', user.id)
    .order('last_modified_at', { ascending: false });

  if (error) {
    logger.error('Failed to fetch books', {
      context: 'actions/books.listBooks',
      error: error.message,
      metadata: { userId: user.id },
    });
    throw new Error('Failed to fetch books');
  }

  // Transform books to include extracted metadata without full book_data
  const booksWithMetadata: BookSummary[] = (books || []).map((book) => {
    const bookData = book.book_data as Record<string, unknown> | null;
    const whiteboardData = bookData?.whiteboard as Record<string, unknown> | undefined;
    const bookSection = bookData?.book as Record<string, unknown> | undefined;

    return {
      id: book.id,
      title: book.title || 'Untitled',
      is_active: book.is_active ?? false,
      created_at: book.created_at || new Date().toISOString(),
      last_modified_at: book.last_modified_at || new Date().toISOString(),
      version: book.version ?? 1,
      book_type: (bookSection?.bookType as string) || null,
      target_age_group: (bookSection?.targetAgeGroup as string) || null,
      entry_strategy: (whiteboardData?.entryStrategy as string) || null,
      whiteboard_complete:
        whiteboardData?.isComplete === true || whiteboardData?.currentPhase === 'complete',
    };
  });

  return { books: booksWithMetadata };
}

/**
 * Get single book with full data
 */
export async function getBook(bookId: string): Promise<{ book: Book }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  // EGRESS OPTIMIZATION: Select only needed columns instead of *
  const { data: book, error } = await supabase.from('cnt_books')
    .select('id, user_id, world_id, title, book_data, ui_state, is_active, version, created_at, last_modified_at')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .single();

  if (error || !book) {
    logger.warn('Book not found', {
      context: 'actions/books.getBook',
      metadata: { bookId, userId: user.id },
    });
    throw new Error('Book not found');
  }

  return { book: book as unknown as Book };
}

/**
 * Create new book
 */
export async function createBook(input: CreateBookInput): Promise<{ book: Book }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  if (!input.title) {
    throw new Error('Title is required');
  }

  const { data: book, error } = await supabase.from('cnt_books')
    .insert({
      user_id: user.id,
      title: input.title,
      book_data: (input.bookData || {}) as Json,
      ui_state: (input.uiState || {}) as Json,
      is_active: false,
      version: 1,
    })
    .select()
    .single();

  if (error) {
    logger.error('Failed to create book', {
      context: 'actions/books.createBook',
      error: error.message,
      metadata: { userId: user.id },
    });
    throw new Error('Failed to create book');
  }

  logger.info('Book created', {
    context: 'actions/books.createBook',
    metadata: { bookId: book.id, userId: user.id },
  });

  revalidatePath('/books');
  return { book: book as unknown as Book };
}

/**
 * Update existing book (title, bookData, uiState)
 */
export async function updateBook(bookId: string, input: UpdateBookInput): Promise<{ book: Book }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  // Fetch current book to get version
  const { data: currentBook } = await supabase.from('cnt_books')
    .select('version')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .single();

  // Build update object with only provided fields
  const updateData: Record<string, unknown> = {};
  if (input.title !== undefined) updateData.title = input.title;
  if (input.uiState !== undefined) updateData.ui_state = input.uiState;
  if (input.bookData !== undefined) updateData.book_data = input.bookData;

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
      context: 'actions/books.updateBook',
      error: error?.message,
      metadata: { bookId, userId: user.id },
    });
    throw new Error('Failed to update book');
  }

  logger.info('Book updated', {
    context: 'actions/books.updateBook',
    metadata: { bookId, userId: user.id },
  });

  revalidatePath('/books');
  revalidatePath(`/books/${bookId}`);
  return { book: book as unknown as Book };
}

/**
 * Delete book
 */
export async function deleteBook(bookId: string): Promise<{ success: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  const { error } = await supabase.from('cnt_books').delete().eq('id', bookId).eq('user_id', user.id);

  if (error) {
    logger.error('Failed to delete book', {
      context: 'actions/books.deleteBook',
      error: error.message,
      metadata: { bookId, userId: user.id },
    });
    throw new Error('Failed to delete book');
  }

  logger.info('Book deleted', {
    context: 'actions/books.deleteBook',
    metadata: { bookId, userId: user.id },
  });

  revalidatePath('/books');
  return { success: true };
}

/**
 * Set book as active (only one active book at a time per user)
 */
export async function activateBook(bookId: string): Promise<{ book: Book }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  // First, deactivate all user's books
  const { error: deactivateError } = await supabase.from('cnt_books')
    .update({ is_active: false })
    .eq('user_id', user.id);

  if (deactivateError) {
    logger.error('Failed to deactivate books', {
      context: 'actions/books.activateBook',
      error: deactivateError.message,
      metadata: { userId: user.id },
    });
    throw new Error('Failed to activate book');
  }

  // Then activate the requested book
  const { data: book, error: activateError } = await supabase.from('cnt_books')
    .update({ is_active: true })
    .eq('id', bookId)
    .eq('user_id', user.id)
    .select()
    .single();

  if (activateError || !book) {
    logger.error('Failed to activate book', {
      context: 'actions/books.activateBook',
      error: activateError?.message,
      metadata: { bookId, userId: user.id },
    });
    throw new Error('Failed to activate book');
  }

  logger.info('Book activated', {
    context: 'actions/books.activateBook',
    metadata: { bookId, userId: user.id },
  });

  revalidatePath('/books');
  return { book: book as unknown as Book };
}
