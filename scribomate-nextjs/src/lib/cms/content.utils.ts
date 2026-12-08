/**
 * Locale-aware content utilities for CMS channel book pages.
 *
 * Handles the logic of selecting the correct section content
 * based on the channel book's locale vs the book's native language.
 *
 * @since Story cms04: Public Channel Pages
 */

interface SectionDraft {
  content: string;
  [key: string]: unknown;
}

interface SectionRewrite {
  content: string;
  [key: string]: unknown;
}

interface SectionTranslation {
  name?: string;
  content: string;
  [key: string]: unknown;
}

interface SectionInput {
  name: string;
  rewrite?: SectionRewrite | null;
  drafts?: SectionDraft[] | null;
  translations?: Record<string, SectionTranslation> | null;
}

export interface SectionContentResult {
  name: string;
  content: string;
  isTranslation: boolean;
}

/**
 * Get section content for the specified locale.
 *
 * - If locale matches native book language -> return native content (rewrite or first draft)
 * - If locale differs and translation exists -> return translation
 * - If locale differs but no translation -> fallback to native content
 */
export function getSectionContent(
  section: SectionInput,
  locale: string,
  nativeLanguage: string,
): SectionContentResult {
  // Native language: use rewrite or first draft
  if (locale === nativeLanguage) {
    return {
      name: section.name,
      content: section.rewrite?.content || section.drafts?.[0]?.content || '',
      isTranslation: false,
    };
  }

  // Different locale: try translation
  const translation = section.translations?.[locale];
  if (translation?.content) {
    return {
      name: translation.name || section.name,
      content: translation.content,
      isTranslation: true,
    };
  }

  // Fallback to native content
  return {
    name: section.name,
    content: section.rewrite?.content || section.drafts?.[0]?.content || '',
    isTranslation: false,
  };
}
