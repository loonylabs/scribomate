// src/lib/services/exportService.ts
/**
 * Export service for Section Creator - generates book markdown preview.
 *
 * Refactored for Entity Schema: Sections are now stored in cnt_book_sections table.
 * This service accepts sections as a parameter since it cannot use React contexts.
 *
 * @since Entity Schema Refactoring
 * @updated Audio/Export Refactoring v1.0 - Uses shared content utilities
 */

import type { ScribomateBookData, BookSection } from '@/types/ScribomateBookData';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { logger } from '@/lib/logging';

/**
 * Export Service for Section Creator
 * Provides markdown generation and export functionality
 */
class ExportService {
  /**
   * Generates Markdown preview from all sections.
   * Sections are now passed as a parameter (from SectionContext).
   *
   * @param scribomateData - Unified ScribomateBookData for book metadata
   * @param sections - BookSection[] from SectionContext
   * @param bookTitle - Optional: Title of the book for header
   * @returns Formatted Markdown string with all section drafts
   */
  generateBookMarkdown(
    scribomateData: ScribomateBookData,
    sections: BookSection[],
    bookTitle?: string
  ): string {
    // Type guards
    if (!sections || !Array.isArray(sections)) {
      logger.warn('No sections provided', { context: 'ExportService' });
      return '';
    }

    if (sections.length === 0) {
      return '# No Content\n\nNo sections have been created yet.';
    }

    const title = bookTitle ||
      (scribomateData.book as any).genre?.Title ||
      (scribomateData.book as any).narrative?.Title ||
      'Untitled Book';

    // Build markdown
    let markdown = `# ${title}\n\n`;
    let sectionsWithContent = 0;

    // Pattern for checking real content (at least one word with 3+ chars)
    const REAL_CONTENT_PATTERN = /\w{3,}/;

    // Sort sections by sectionOrder
    const sortedSections = [...sections].sort((a, b) => a.sectionOrder - b.sectionOrder);

    sortedSections.forEach((section, index) => {
      // Get content directly from section (no more finalizedSections lookup)
      const content = getPrioritizedSectionContent(section);

      // Validate content
      const trimmedLength = content.trim().length;
      const hasRealContent = REAL_CONTENT_PATTERN.test(content);
      const heading = section.name || `Section ${index + 1}`;

      if (trimmedLength > 0 && hasRealContent) {
        markdown += `## ${heading}\n\n`;
        markdown += `${content.trim()}\n\n`;
        markdown += `---\n\n`; // Separator between sections
        sectionsWithContent++;
      }
    });

    // If no content found, return helpful message
    if (sectionsWithContent === 0) {
      return '# No Content\n\nNo sections have been finalized yet. Please complete at least one section in the Section Creator.';
    }

    logger.info('Generated markdown', { context: 'ExportService', metadata: { sectionsWithContent, totalSections: sections.length } });
    return markdown;
  }

  /**
   * Exports Book Preview Markdown as .md file (Web platform)
   *
   * @param markdown - Pre-formatted Markdown string
   * @param bookTitle - Title for filename
   * @returns Promise<boolean> - true if successful
   */
  async exportBookAsMarkdown(markdown: string, bookTitle: string): Promise<boolean> {
    // Validate input
    if (!markdown || markdown.trim().length === 0) {
      logger.warn('Cannot export empty markdown', { context: 'ExportService' });
      return false;
    }

    try {
      const blob = new Blob([markdown], { type: 'text/markdown; charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');

      // Generate filename: {bookTitle}-preview-YYYY-MM-DD.md
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`;
      const sanitizedTitle = bookTitle.replace(/[^a-z0-9]/gi, '-').toLowerCase();
      const filename = `${sanitizedTitle}-preview-${dateStr}.md`;

      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();

      // Cleanup
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 0);

      logger.info('Book preview exported', { context: 'ExportService', metadata: { filename } });
      return true;
    } catch (error) {
      logger.error('Book markdown export error', { context: 'ExportService', error: String(error) });
      return false;
    }
  }
}

// Export singleton instance
export const exportService = new ExportService();
