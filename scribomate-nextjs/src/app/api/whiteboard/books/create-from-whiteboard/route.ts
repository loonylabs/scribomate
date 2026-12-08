/**
 * Create Book from Whiteboard API
 *
 * POST /api/whiteboard/books/create-from-whiteboard
 * Creates a new book from whiteboard session prompts
 *
 * @since Entity Schema Refactoring:
 * - Auto-creates a world for the new book
 * - Extracted characters can be stored in cnt_entities (future enhancement)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWorldRepository } from '@/repositories/world.repository';

interface GeneratedPrompt {
  category: string;
  title: string;
  content: string;
  confidence: number;
}

interface CreateBookRequest {
  bookName: string;
  generatedPrompts: GeneratedPrompt[];
  whiteboardSessionId: string;
}

export async function POST(request: NextRequest) {
  const context = 'api/whiteboard/books/create-from-whiteboard.POST';

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body: CreateBookRequest = await request.json();
    const { bookName, generatedPrompts, whiteboardSessionId } = body;

    if (!bookName?.trim()) {
      return errors.validation('Book name is required');
    }

    logger.info('Creating book from whiteboard', {
      context,
      metadata: {
        userId: user.id,
        bookName,
        promptCount: generatedPrompts?.length || 0,
        sessionId: whiteboardSessionId
      }
    });

    // Transform prompts into book_data structure
    const promptsByCategory = (generatedPrompts || []).reduce((acc, prompt) => {
      acc[prompt.category] = {
        title: prompt.title,
        content: prompt.content,
        confidence: prompt.confidence
      };
      return acc;
    }, {} as Record<string, { title: string; content: string; confidence: number }>);

    // Step 1: Create world for this book
    const worldRepo = createWorldRepository();
    const world = await worldRepo.create(user.id, `${bookName.trim()}'s World`);

    logger.debug('World created for whiteboard book', {
      context,
      metadata: { worldId: world.id, bookName }
    });

    // Step 2: Create book with whiteboard data and world reference
    const bookData = {
      whiteboard: {
        sessionId: whiteboardSessionId,
        isComplete: true,
        currentPhase: 'complete',
        prompts: promptsByCategory,
        completedAt: new Date().toISOString()
      },
      book: {
        title: bookName.trim(),
        worldId: world.id
      }
    };

    const { data: book, error } = await supabase.from('cnt_books')
      .insert({
        user_id: user.id,
        world_id: world.id,
        title: bookName.trim(),
        book_data: bookData,
        ui_state: {},
        is_active: false,
        version: 1
      })
      .select()
      .single();

    if (error) {
      logger.error('Failed to create book from whiteboard', {
        context,
        error: error.message,
        metadata: { userId: user.id, worldId: world.id }
      });
      // Note: World was created but book failed. In future, we may want to delete the orphan world.
      return errors.internal('Failed to create book');
    }

    logger.info('Book created from whiteboard successfully', {
      context,
      metadata: {
        bookId: book.id,
        worldId: world.id,
        userId: user.id,
        sessionId: whiteboardSessionId
      }
    });

    return NextResponse.json({
      success: true,
      book: {
        id: book.id,
        title: book.title,
        worldId: world.id
      }
    }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Create book from whiteboard error', {
      context,
      error: errorMessage
    });
    return errors.internal(errorMessage);
  }
}
