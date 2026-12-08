/**
 * useExLibrisPlateSubtitle
 *
 * Single helper that picks the bottom-italic micro-text for the
 * ExLibrisBookplate inside an ExportStudio nav card. Prefers the first
 * extracted character's first name (e.g. "Mira"); falls back to a
 * truncated book title; returns null if nothing is available.
 *
 * Same value across all 4 simple-mode cards so the bookplate identifies
 * the BOOK, not the export type.
 */

import { useMemo } from 'react';
import { useExportStudio } from '../ExportStudioContext';

const MAX_LEN = 14;

export function useExLibrisPlateSubtitle(): string | null {
  const { characters, illustration } = useExportStudio();
  const protagonistName = characters?.[0]?.name;
  const storyTitle = illustration?.storyTitle;

  return useMemo(() => {
    if (protagonistName && protagonistName.trim().length > 0) {
      const first = protagonistName.trim().split(/\s+/)[0];
      if (first.length <= MAX_LEN) return first;
      return first.slice(0, MAX_LEN - 1) + '…';
    }
    const title = storyTitle?.trim();
    if (!title) return null;
    if (title.length <= MAX_LEN) return title;
    return title.slice(0, MAX_LEN - 1) + '…';
  }, [protagonistName, storyTitle]);
}
