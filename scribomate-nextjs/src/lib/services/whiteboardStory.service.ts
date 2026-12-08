/**
 * Whiteboard Story Service
 *
 * Client-side persistence functions for Whiteboard Story feature.
 * Follows the Story Spark pattern: draft saved to book_data during flow,
 * config saved on completion.
 */

import type {
  WhiteboardStoryConfig,
  WhiteboardStoryLoadResult,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';
import type { BookSection, ScribomateBookData } from '@/types/ScribomateBookData';
import { apiClient } from './api.client';
import { logger } from '@/lib/logging';

// ============================================
// LOAD FUNCTION
// ============================================

/**
 * Count words in a string
 */
function countWords(text: string): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Unified load function for Whiteboard Story books.
 * Returns discriminated union based on book state:
 * - 'new': Book has no Whiteboard Story data
 * - 'draft': Book has in-progress draft (resume flow)
 * - 'completed': Book has generated story (show result)
 *
 * Takes already-loaded bookData from context (single source of truth) to avoid
 * a redundant /api/books/[bookId] fetch on every story-config change.
 */
export async function loadWhiteboardStoryBook(
  bookId: string,
  bookData: ScribomateBookData | null
): Promise<WhiteboardStoryLoadResult> {
  try {
    const bookSection = bookData?.book as
      | { creationMode?: string; whiteboardStoryConfig?: WhiteboardStoryConfig }
      | undefined;

    // Check if this is a whiteboard-story book
    if (bookSection?.creationMode !== 'whiteboard-story') {
      logger.debug('Book is not a whiteboard-story book', { context: 'WhiteboardStory', metadata: { bookId } });
      return { type: 'new' };
    }

    // Check for completed story (whiteboardStoryConfig exists means generation completed)
    if (bookSection.whiteboardStoryConfig) {
      logger.debug('Found completed whiteboard story, loading sections', { context: 'WhiteboardStory' });

      // Fetch sections from database
      const sectionsResponse = await apiClient.get<{ success: boolean; sections: BookSection[] }>(
        `/api/books/${bookId}/sections`
      );

      if (!sectionsResponse.success || !sectionsResponse.sections?.length) {
        // This is the "concept extracted but section-writing not finished
        // yet" case — book_data has whiteboardStoryConfig.generatedAt set
        // (written at end of story phase) but cnt_book_sections rows are
        // still being inserted by the section-writing phase. Returning
        // 'new' is a fallback so the UI doesn't crash; the caller (page)
        // already handles this via `bookPipeline.isRunning` to keep the
        // page shell rendered until the pipeline completes.
        logger.debug('Story config present but no sections yet (pipeline mid-section-writing or partial run)', {
          context: 'WhiteboardStory',
          metadata: { bookId },
        });
        return { type: 'new' };
      }

      const config = bookSection.whiteboardStoryConfig;

      // Convert database sections to GeneratedWhiteboardSection format
      const sections: GeneratedWhiteboardSection[] = sectionsResponse.sections
        .sort((a, b) => a.sectionOrder - b.sectionOrder)
        .map((dbSection, index) => {
          const content = dbSection.selectedDraft?.content || '';
          const wordCount = (dbSection.wordCount != null && !isNaN(dbSection.wordCount))
            ? dbSection.wordCount
            : countWords(content);
          return {
            index,
            title: dbSection.name,
            content,
            wordCount,
          };
        });

      logger.info('Loaded completed whiteboard story', { context: 'WhiteboardStory', metadata: { bookId, sectionCount: sections.length } });

      return {
        type: 'completed',
        config,
        sections,
      };
    }

    // No completed story
    logger.debug('No draft or completed whiteboard story found', { context: 'WhiteboardStory', metadata: { bookId } });
    return { type: 'new' };

  } catch (error) {
    logger.error('Failed to load whiteboard story book', { context: 'WhiteboardStory', error: String(error) });
    return { type: 'new' };
  }
}

