/**
 * Books API
 *
 * GET /api/books - List all books for authenticated user (paginated)
 * POST /api/books - Create a new book
 *
 * Query parameters for GET:
 *   - page: number (default: 1) - Page number (1-indexed)
 *   - limit: number (default: 20, max: 100) - Items per page
 *   - offset: number - Alternative to page-based pagination
 *   - sort: 'recent' - Sort by last_modified_at DESC only (ignores sort_order, used by dashboard)
 *
 * NOTE: Books are created WITHOUT a world by default.
 * World creation is handled on-demand by BookCreator when needed.
 * This supports world-less flows like Story Spark and Whiteboard.
 */

import { NextRequest } from 'next/server';
import type { Json } from '@/lib/supabase/database.types';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import {
  errors,
  validateBody,
  successResponse,
  paginatedResponse,
  parsePagination,
} from '@/lib/api';
import { createBookSchema } from '@/lib/api/schemas/books.schema';

export async function GET(request: NextRequest) {
  const context = 'api/books.GET';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Parse pagination and filter parameters
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams, { defaultLimit: 20, maxLimit: 2000 });
    const statusFilter = searchParams.get('status');
    const sortMode = searchParams.get('sort');

    // First, get total count (with optional status filter)
    let countQuery = supabase.from('cnt_books')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);
    if (statusFilter && ['idea', 'in_progress', 'completed', 'published'].includes(statusFilter)) {
      countQuery = countQuery.eq('status', statusFilter);
    }
    const { count: totalCount, error: countError } = await countQuery;

    if (countError) {
      logger.error('Failed to count books', { context, error: countError.message });
      return errors.internal('Failed to fetch books');
    }

    // Fetch paginated books with JSON path extraction for metadata
    // EGRESS OPTIMIZATION: Extract only needed fields from book_data JSONB instead of loading entire blob
    let booksQuery = supabase.from('cnt_books')
      .select(`
        id,
        title,
        is_active,
        status,
        sort_order,
        tags,
        created_at,
        last_modified_at,
        version,
        book_data->book->>language,
        book_data->book->>bookType,
        book_data->book->>targetAgeGroup,
        book_data->book->>creationMode,
        kid_name:book_data->book->miraSeed->>childName,
        book_data->ui->bookCreator->>currentStep,
        plot_mgmt_genre:book_data->plotManagement->>genre,
        plot_mgmt_audience:book_data->plotManagement->>audience,
        plot_mgmt_description:book_data->plotManagement->>description,
        plot_mgmt_notes:book_data->plotManagement->>notes
      `)
      .eq('user_id', user.id);
    if (statusFilter && ['idea', 'in_progress', 'completed', 'published'].includes(statusFilter)) {
      booksQuery = booksQuery.eq('status', statusFilter);
    }
    const orderedQuery = sortMode === 'recent'
      ? booksQuery.order('last_modified_at', { ascending: false })
      : booksQuery.order('sort_order', { ascending: true }).order('last_modified_at', { ascending: false });
    const { data: books, error } = await orderedQuery
      .range(pagination.offset, pagination.offset + pagination.limit - 1);

    if (error) {
      logger.error('Failed to fetch books', { context, error: error.message });
      return errors.internal('Failed to fetch books');
    }

    // Fetch related data for only the books on this page
    const bookIds = (books || []).map((b: any) => b.id);
    let whiteboardSessions: Record<string, {
      entry_strategy: string | null;
      is_complete: boolean;
      current_phase: string | null;
      last_navigated_to: string | null;
      story_intelligence: { overallRating: number; dimensions: Record<string, number>; genre: string; ageGroup: string; evaluatedAtStage: string; generatedAt: string } | null;
    }> = {};
    const bookSectionsStatus: Record<string, 'in_progress' | 'complete'> = {};
    const bookSectionStats: Record<string, { sectionCount: number; wordCount: number }> = {};

    if (bookIds.length > 0) {
      // Fetch whiteboard sessions for current page's books only
      // Extract entryStrategy and lastNavigatedTo from session_data JSONB
      // ORDER BY updated_at DESC so most recent session per book wins
      const { data: sessions, error: sessionsError } = await supabase.from('sess_whiteboard')
        .select('book_id, is_complete, current_phase, session_data')
        .eq('user_id', user.id)
        .in('book_id', bookIds)
        .order('updated_at', { ascending: false });

      if (!sessionsError && sessions) {
        whiteboardSessions = sessions.reduce((acc: typeof whiteboardSessions, session: any) => {
          // Only keep the first (most recently updated) session per book
          if (session.book_id && !acc[session.book_id]) {
            const sd = session.session_data || {};
            acc[session.book_id] = {
              entry_strategy: sd.entryStrategy || null,
              is_complete: session.is_complete === true,
              current_phase: session.current_phase,
              last_navigated_to: sd.lastNavigatedTo || null,
              story_intelligence: sd.storyIntelligence || null,
            };
          }
          return acc;
        }, {});
      }

      // EGRESS OPTIMIZATION: Use DB function for section stats aggregation
      // Reduces egress from N rows (all sections) to 1 row per book
      const { data: sectionStats, error: sectionsError } = await supabase
        .rpc('get_book_section_stats', { p_book_ids: bookIds });

      if (!sectionsError && sectionStats) {
        sectionStats.forEach((stat: {
          book_id: string;
          section_count: number;
          finalized_count: number;
          total_word_count: number;
          sections_status: string;
        }) => {
          bookSectionStats[stat.book_id] = {
            sectionCount: stat.section_count,
            wordCount: stat.total_word_count,
          };
          if (stat.sections_status === 'complete') {
            bookSectionsStatus[stat.book_id] = 'complete';
          } else if (stat.sections_status === 'in_progress') {
            bookSectionsStatus[stat.book_id] = 'in_progress';
          }
        });
      }
    }

    // Transform books to include extracted metadata
    // EGRESS OPTIMIZATION: Metadata is now extracted via JSON path in SQL query
    const booksWithMetadata = (books || []).map((book: any) => {
      const bookLanguage = book.language || null;
      const whiteboardSession = whiteboardSessions[book.id];

      return {
        id: book.id,
        title: book.title,
        is_active: book.is_active,
        status: book.status || 'in_progress',
        sort_order: book.sort_order ?? 0,
        tags: book.tags || [],
        created_at: book.created_at,
        last_modified_at: book.last_modified_at,
        version: book.version,
        book_language: bookLanguage,
        book_type: book.bookType || null,
        target_age_group: book.targetAgeGroup || null,
        creation_mode: book.creationMode || null,
        kid_name: book.kid_name || null,
        entry_strategy: whiteboardSession?.entry_strategy || null,
        // Whiteboard is "complete" only when user explicitly clicked "Go to Book Creator"
        // NOT just when prompts are extracted (is_complete/current_phase === 'complete')
        whiteboard_complete: whiteboardSession?.last_navigated_to === 'book-creator',
        book_creator_step: book.currentStep || null,
        sections_status: bookSectionsStatus[book.id] || 'none',
        section_count: bookSectionStats[book.id]?.sectionCount || 0,
        total_word_count: bookSectionStats[book.id]?.wordCount || 0,
        genre_name: book.plot_mgmt_genre || null,
        audience_description: book.plot_mgmt_audience || null,
        description: book.plot_mgmt_description || null,
        notes: book.plot_mgmt_notes || null,
        story_intelligence: whiteboardSession?.story_intelligence || null,
      };
    });

    logger.debug('Books fetched', {
      context,
      metadata: { userId: user.id, page: pagination.page, count: booksWithMetadata.length, total: totalCount },
    });

    return paginatedResponse(booksWithMetadata, pagination, totalCount || 0);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('List books error', { context, error: errorMessage });
    return errors.internal('Internal server error');
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Validate request body with Zod
    const body = await request.json();
    const validation = validateBody(body, createBookSchema);

    if (!validation.success) {
      return validation.response;
    }

    const { title, bookData, uiState, worldId, status, tags } = validation.data;

    // Use provided worldId or null (no auto-creation)
    // World creation is handled on-demand by BookCreator when needed
    const finalWorldId = worldId || null;

    // Inject worldId into bookData.book for frontend compatibility (if provided)
    const enrichedBookData = {
      ...(bookData || {}),
      book: {
        ...(bookData?.book || {}),
        ...(finalWorldId ? { worldId: finalWorldId } : {}),
      },
    };

    const { data: book, error } = await supabase.from('cnt_books')
      .insert({
        user_id: user.id,
        world_id: finalWorldId,
        title: title || 'Untitled Book',
        book_data: enrichedBookData as unknown as Json,
        ui_state: (uiState || {}) as unknown as Json,
        is_active: false,
        version: 1,
        ...(status ? { status } : {}),
        ...(tags ? { tags } : {}),
      })
      .select()
      .single();

    if (error) {
      logger.error('Failed to create book', {
        context: 'api/books.POST',
        error: error.message,
      });
      return errors.internal('Failed to create book');
    }

    logger.info('Book created', {
      context: 'api/books.POST',
      metadata: { bookId: book.id, worldId: finalWorldId, userId: user.id },
    });

    // Return book (world is null unless explicitly provided)
    return successResponse(
      {
        book,
      },
      undefined,
      201
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Create book error', {
      context: 'api/books.POST',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
