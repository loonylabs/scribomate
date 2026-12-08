/**
 * Translation Timeline Utilities
 *
 * Helper functions for building translated chapters and determining
 * which languages are available for the Timeline Editor.
 *
 * @since Translation Story 4 (TR04)
 */

import type { ChapterData } from '@/components/shared/ExportStudio/types';
import type { SectionTranslation } from '@/shared/types/translation.types';
import { CACHE_POLICIES } from '@/lib/storage/cachePolicy.config';

/**
 * Translations data for a single section, keyed by locale.
 * This is the shape of cnt_book_sections.translations JSONB.
 */
export type SectionTranslationsMap = Record<string, SectionTranslation>;

/**
 * Section with translations data, as loaded from DB or API.
 */
export interface SectionWithTranslations {
  id: string;
  translations?: SectionTranslationsMap | null;
}

/**
 * Available locale info for the Timeline Editor language dropdown.
 */
export interface AvailableLocale {
  /** Locale code (e.g. 'de', 'en') */
  locale: string;
  /** Whether all sections have translation + TTS audio */
  ready: boolean;
  /** Number of sections missing TTS audio */
  missingTts: number;
  /** Number of sections missing translation text */
  missingTranslation: number;
}

/**
 * Rebuilds the chapters array with translated audio refs, names, and durations.
 *
 * When the user switches to a non-native language, this function swaps:
 * - chapter.name → translated section name
 * - chapter.audioMediaRef → translated TTS audio MediaRef
 * - chapter.audioDurationMs → translated TTS audio duration
 *
 * If a section has no translation for the target locale, it keeps native data
 * and marks isTranslated = false.
 */
export function buildTranslatedChapters(
  nativeChapters: ChapterData[],
  sectionsWithTranslations: SectionWithTranslations[],
  targetLocale: string
): ChapterData[] {
  return nativeChapters.map((chapter) => {
    const section = sectionsWithTranslations.find((s) => s.id === chapter.id);
    const translation = section?.translations?.[targetLocale];

    if (!translation) {
      return { ...chapter };
    }

    const storagePath = translation.ttsAudio?.storagePath;
    return {
      ...chapter,
      name: translation.name || chapter.name,
      audioMediaRef: storagePath
        ? { kind: 'gdrive' as const, fileId: storagePath, cachePolicy: CACHE_POLICIES['section-audio'] }
        : null,
      audioDurationMs: translation.ttsAudio?.audioDurationMs ?? undefined,
      hasAudio: !!storagePath,
    };
  });
}

/**
 * Determines which languages are available for the Timeline Editor.
 *
 * A locale is "ready" when ALL sections have both:
 * 1. A translation (name + content)
 * 2. TTS audio (ttsAudio with storagePath)
 *
 * Native locale is always ready with missingTts = 0.
 */
export function getAvailableLocalesForTimeline(
  sectionsWithTranslations: SectionWithTranslations[],
  nativeLocale: string
): AvailableLocale[] {
  // Collect all locales that appear in any section's translations
  const allLocales = new Set<string>();
  for (const section of sectionsWithTranslations) {
    if (section.translations) {
      for (const locale of Object.keys(section.translations)) {
        allLocales.add(locale);
      }
    }
  }

  const result: AvailableLocale[] = [
    { locale: nativeLocale, ready: true, missingTts: 0, missingTranslation: 0 },
  ];

  for (const locale of allLocales) {
    if (locale === nativeLocale) continue;

    let missingTranslation = 0;
    let missingTts = 0;

    for (const section of sectionsWithTranslations) {
      const translation = section.translations?.[locale];
      if (!translation?.content) {
        missingTranslation++;
        missingTts++; // If no translation, also no TTS
      } else if (!translation.ttsAudio?.storagePath) {
        missingTts++;
      }
    }

    result.push({
      locale,
      ready: missingTts === 0 && missingTranslation === 0,
      missingTts,
      missingTranslation,
    });
  }

  return result;
}
