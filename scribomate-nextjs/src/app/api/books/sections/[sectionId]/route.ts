/**
 * Individual Section API
 *
 * GET /api/books/sections/[sectionId] - Get a specific section
 * PATCH /api/books/sections/[sectionId] - Update a section
 * DELETE /api/books/sections/[sectionId] - Delete a section
 *
 * @since Entity Schema Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';
import { errors } from '@/lib/api';

interface RouteParams {
  params: Promise<{ sectionId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { sectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const sectionRepo = createBookSectionRepository();
    const section = await sectionRepo.loadById(sectionId);

    if (!section) {
      return errors.notFound('Section');
    }

    // Verify user owns the book that contains this section
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', section.bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Section');
    }

    return NextResponse.json({ success: true, section });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load section', {
      context: 'GET /api/books/sections/[sectionId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { sectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const sectionRepo = createBookSectionRepository();
    const existingSection = await sectionRepo.loadById(sectionId);

    if (!existingSection) {
      return errors.notFound('Section');
    }

    // Verify user owns the book
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', existingSection.bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Section');
    }

    const body = await request.json();

    // Extract allowed updates
    // Note: Use 'field in body' instead of 'body[field] !== undefined'
    // This allows explicitly setting fields to null (e.g., clearing selectedDraft)
    // undefined values are stripped by JSON.stringify, but null values are preserved
    const updates: Record<string, unknown> = {};
    const allowedFields = [
      'name', 'description', 'sectionOrder', 'beats', 'selectedBeat',
      'drafts', 'selectedDraft', 'critiqueCategories', 'rewrite', 'summary',
      'suggestions', 'pinnedItems', 'currentStep', 'status', 'wordCount'
    ];

    for (const field of allowedFields) {
      if (field in body) {
        updates[field] = body[field];
      }
    }

    const section = await sectionRepo.update(sectionId, updates);

    logger.debug('Section updated', {
      context: 'PATCH /api/books/sections/[sectionId]',
      metadata: { sectionId, userId: user.id },
    });

    return NextResponse.json({ success: true, section });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update section', {
      context: 'PATCH /api/books/sections/[sectionId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { sectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Load section to get bookId for cascade delete
    const sectionRepo = createBookSectionRepository();
    const existingSection = await sectionRepo.loadById(sectionId);

    if (!existingSection) {
      return errors.notFound('Section');
    }

    // Use EntityCascadeService for proper cleanup (export storage files + section)
    const result = await EntityCascadeService.deleteSection(
      sectionId,
      existingSection.bookId,
      user.id
    );

    if (!result.success) {
      logger.error('Failed to delete section (cascade)', {
        context: 'DELETE /api/books/sections/[sectionId]',
        metadata: { sectionId, userId: user.id, errors: result.errors },
      });
      return errors.internal('Failed to delete section');
    }

    logger.info('Section deleted with cascade', {
      context: 'DELETE /api/books/sections/[sectionId]',
      metadata: {
        sectionId,
        userId: user.id,
        exportStorageFilesDeleted: result.deleted.exportStorageFiles,
      },
    });

    return NextResponse.json({
      success: true,
      deleted: result.deleted,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete section', {
      context: 'DELETE /api/books/sections/[sectionId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
