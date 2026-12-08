/**
 * useSectionTranslations Hook
 *
 * Fetches all section translations for a book in a single API call.
 * Used by VideoDetail for language switching in the Timeline Editor.
 *
 * Returns sections with their full translations JSONB, which can be used
 * with buildTranslatedChapters() and getAvailableLocalesForTimeline().
 *
 * @since Translation Story 4 (TR04)
 */

import { useState, useEffect, useCallback } from 'react';
import { logger } from '@/lib/logging';
import type { SectionTranslations } from '@/shared/types/translation.types';
import type { SectionWithTranslations } from '@/lib/utils/translationTimeline.utils';

import { apiFetch } from '@/lib/api/apiFetch';
export interface UseSectionTranslationsReturn {
  /** Sections with their translations data */
  sections: SectionWithTranslations[];
  /** Whether the data is loading */
  isLoading: boolean;
  /** Whether translations exist for any locale */
  hasTranslations: boolean;
  /** Refetch translations data */
  refetch: () => void;
}

/**
 * Fetches all sections with their translations JSONB for a book.
 * Uses the `locale=all` mode of the translation history API.
 */
export function useSectionTranslations(bookId: string): UseSectionTranslationsReturn {
  const [sections, setSections] = useState<SectionWithTranslations[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchTrigger, setFetchTrigger] = useState(0);

  const refetch = useCallback(() => {
    setFetchTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!bookId) return;

    let cancelled = false;
    setIsLoading(true);

    apiFetch(`/api/exports/section-translation/history/${bookId}?locale=all`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data.success && data.data?.sections) {
          setSections(
            data.data.sections.map((s: { id: string; name: string; translations: SectionTranslations }) => ({
              id: s.id,
              translations: s.translations,
            }))
          );
        }
      })
      .catch((error) => {
        if (cancelled) return;
        logger.warn('[useSectionTranslations] Failed to fetch translations', {
          context: 'useSectionTranslations',
          metadata: { bookId, error: String(error) },
        });
        // Non-critical — VideoDetail works without translations (native language only)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, fetchTrigger]);

  const hasTranslations = sections.some(
    (s) => s.translations && Object.keys(s.translations).length > 0
  );

  return { sections, isLoading, hasTranslations, refetch };
}
