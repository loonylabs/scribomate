/**
 * Content Utilities
 *
 * Shared utilities for extracting prioritized content from sections.
 * Used by PDF export, Audio export, and Markdown export.
 *
 * @since Audio/Export Refactoring v1.0
 */

/**
 * Section with content from database (snake_case) or TypeScript (camelCase)
 *
 * Supports both naming conventions:
 * - Database format: selected_draft (snake_case)
 * - TypeScript format: selectedDraft (camelCase)
 */
interface SectionWithContent {
  rewrite?: { content?: string } | null;
  selected_draft?: { content?: string } | null;
  selectedDraft?: { content?: string } | null;
}

/**
 * Get prioritized content from a section.
 *
 * Priority order:
 * 1. rewrite.content (highest - user has edited after AI generation)
 * 2. selected_draft.content / selectedDraft.content (AI-generated draft)
 * 3. Empty string (fallback)
 *
 * Supports both database format (snake_case) and TypeScript format (camelCase)
 * for the selected_draft/selectedDraft field.
 *
 * @param section - Section data with optional rewrite and draft content
 * @returns The best available content string
 *
 * @example
 * // Database format (from Supabase query)
 * const content = getPrioritizedSectionContent({
 *   rewrite: { content: 'Edited content' },
 *   selected_draft: { content: 'Draft content' }
 * });
 * // Returns: 'Edited content'
 *
 * @example
 * // TypeScript format (from BookSection type)
 * const content = getPrioritizedSectionContent({
 *   rewrite: null,
 *   selectedDraft: { content: 'Draft content' }
 * });
 * // Returns: 'Draft content'
 */
export function getPrioritizedSectionContent(section: SectionWithContent): string {
  // Priority 1: Rewrite content (user has edited after AI generation)
  if (section.rewrite?.content) {
    return section.rewrite.content;
  }

  // Priority 2: Selected draft content
  // Support both snake_case (database) and camelCase (TypeScript)
  const draft = section.selected_draft ?? section.selectedDraft;
  if (draft?.content) {
    return draft.content;
  }

  // Fallback: Empty string
  return '';
}

/**
 * Check if a section has any content available
 *
 * @param section - Section data with optional rewrite and draft content
 * @returns true if section has non-empty content
 */
export function hasSectionContent(section: SectionWithContent): boolean {
  const content = getPrioritizedSectionContent(section);
  return content.trim().length > 0;
}

/**
 * Get the content source type for a section
 *
 * @param section - Section data with optional rewrite and draft content
 * @returns 'rewrite' | 'draft' | 'none'
 */
export function getSectionContentSource(
  section: SectionWithContent
): 'rewrite' | 'draft' | 'none' {
  if (section.rewrite?.content) {
    return 'rewrite';
  }

  const draft = section.selected_draft ?? section.selectedDraft;
  if (draft?.content) {
    return 'draft';
  }

  return 'none';
}
