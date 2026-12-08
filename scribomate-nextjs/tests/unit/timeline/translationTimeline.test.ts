/**
 * Tests for Translation Timeline Utilities
 *
 * Tests buildTranslatedChapters() and getAvailableLocalesForTimeline()
 * from src/lib/utils/translationTimeline.utils.ts
 *
 * @since Translation Story 4 (TR04)
 */

import { describe, it, expect } from 'vitest';
import {
  buildTranslatedChapters,
  getAvailableLocalesForTimeline,
  type SectionWithTranslations,
} from '@/lib/utils/translationTimeline.utils';
import type { ChapterData } from '@/components/shared/ExportStudio/types';

// ============================================================================
// Test Data
// ============================================================================

const nativeChapters: ChapterData[] = [
  {
    id: 's1',
    index: 0,
    name: 'Der dunkle Wald',
    hasContent: true,
    imageStatus: null,
    audioMediaRef: { kind: 'gdrive' as const, fileId: 's1_native', cachePolicy: 'mutable-short' },
    audioDurationMs: 5000,
    hasAudio: true,
    isAudioGenerating: false,
    characterCount: 100,
    audioContentChanged: false,
  },
  {
    id: 's2',
    index: 1,
    name: 'Die Reise',
    hasContent: true,
    imageStatus: null,
    audioMediaRef: { kind: 'gdrive' as const, fileId: 's2_native', cachePolicy: 'mutable-short' },
    audioDurationMs: 4000,
    hasAudio: true,
    isAudioGenerating: false,
    characterCount: 80,
    audioContentChanged: false,
  },
  {
    id: 's3',
    index: 2,
    name: 'Das Ende',
    hasContent: true,
    imageStatus: null,
    audioMediaRef: null,
    audioDurationMs: undefined,
    hasAudio: false,
    isAudioGenerating: false,
    characterCount: 60,
    audioContentChanged: false,
  },
];

const sectionsWithTranslations: SectionWithTranslations[] = [
  {
    id: 's1',
    translations: {
      en: {
        name: 'The Dark Forest',
        content: 'Once upon a time...',
        translatedAt: '2026-02-10T10:00:00Z',
        ttsAudio: {
          storagePath: 'fileId_s1_en',
          audioDurationMs: 4800,
          ttsModel: 'google/tts-chirp3',
          ttsVoice: 'en-US-Chirp3-HD-Aoede',
          generatedAt: '2026-02-10T11:00:00Z',
        },
      },
      fr: {
        name: 'La Forêt Sombre',
        content: 'Il était une fois...',
        translatedAt: '2026-02-10T12:00:00Z',
        ttsAudio: null,
      },
    },
  },
  {
    id: 's2',
    translations: {
      en: {
        name: 'The Journey',
        content: 'They set out...',
        translatedAt: '2026-02-10T10:00:00Z',
        ttsAudio: {
          storagePath: 'fileId_s2_en',
          audioDurationMs: 3900,
          ttsModel: 'google/tts-chirp3',
          ttsVoice: 'en-US-Chirp3-HD-Aoede',
          generatedAt: '2026-02-10T11:00:00Z',
        },
      },
    },
  },
  {
    id: 's3',
    translations: {
      en: {
        name: 'The End',
        content: 'And they lived...',
        translatedAt: '2026-02-10T10:00:00Z',
        ttsAudio: {
          storagePath: 'fileId_s3_en',
          audioDurationMs: 3000,
          ttsModel: 'google/tts-chirp3',
          ttsVoice: 'en-US-Chirp3-HD-Aoede',
          generatedAt: '2026-02-10T11:00:00Z',
        },
      },
    },
  },
];

// ============================================================================
// buildTranslatedChapters
// ============================================================================

describe('buildTranslatedChapters', () => {
  it('should swap name and audioMediaRef for translated sections with TTS', () => {
    const result = buildTranslatedChapters(nativeChapters, sectionsWithTranslations, 'en');

    expect(result[0].name).toBe('The Dark Forest');
    expect(result[0].audioMediaRef).toEqual({
      kind: 'gdrive',
      fileId: 'fileId_s1_en',
      cachePolicy: 'mutable-short',
    });
    expect(result[0].audioDurationMs).toBe(4800);
    expect(result[0].hasAudio).toBe(true);
  });

  it('should swap all sections when translation+TTS exist', () => {
    const result = buildTranslatedChapters(nativeChapters, sectionsWithTranslations, 'en');

    expect(result).toHaveLength(3);
    expect(result[0].name).toBe('The Dark Forest');
    expect(result[1].name).toBe('The Journey');
    expect(result[2].name).toBe('The End');
  });

  it('should keep native data when translation missing for section', () => {
    // s2 and s3 don't have French translations
    const result = buildTranslatedChapters(nativeChapters, sectionsWithTranslations, 'fr');

    // s1 has French translation (no TTS though)
    expect(result[0].name).toBe('La Forêt Sombre');
    expect(result[0].audioMediaRef).toBeNull(); // No TTS audio
    expect(result[0].hasAudio).toBe(false);

    // s2 has no French translation — keeps native
    expect(result[1].name).toBe('Die Reise');
    expect(result[1].audioMediaRef).toEqual({
      kind: 'gdrive',
      fileId: 's2_native',
      cachePolicy: 'mutable-short',
    });

    // s3 has no French translation — keeps native
    expect(result[2].name).toBe('Das Ende');
  });

  it('should keep native data when locale has no translations at all', () => {
    const result = buildTranslatedChapters(nativeChapters, sectionsWithTranslations, 'ja');

    expect(result[0].name).toBe('Der dunkle Wald');
    expect(result[1].name).toBe('Die Reise');
    expect(result[2].name).toBe('Das Ende');
  });

  it('should handle empty sections array', () => {
    const result = buildTranslatedChapters(nativeChapters, [], 'en');

    expect(result).toHaveLength(3);
    expect(result[0].name).toBe('Der dunkle Wald');
  });

  it('should handle sections without translations property', () => {
    const sectionsNoTranslations: SectionWithTranslations[] = [
      { id: 's1', translations: null },
      { id: 's2' },
    ];
    const result = buildTranslatedChapters(nativeChapters, sectionsNoTranslations, 'en');

    expect(result[0].name).toBe('Der dunkle Wald');
    expect(result[1].name).toBe('Die Reise');
  });

  it('should use native name as fallback when translated name is empty', () => {
    const sections: SectionWithTranslations[] = [
      {
        id: 's1',
        translations: {
          en: {
            name: '', // Empty name
            content: 'Some content',
            translatedAt: '2026-02-10T10:00:00Z',
          },
        },
      },
    ];
    const result = buildTranslatedChapters(nativeChapters, sections, 'en');

    // Empty string is falsy, so should fall back to native name
    expect(result[0].name).toBe('Der dunkle Wald');
  });

  it('should preserve other chapter properties', () => {
    const result = buildTranslatedChapters(nativeChapters, sectionsWithTranslations, 'en');

    // id should be preserved
    expect(result[0].id).toBe('s1');
    expect(result[1].id).toBe('s2');
  });
});

// ============================================================================
// getAvailableLocalesForTimeline
// ============================================================================

describe('getAvailableLocalesForTimeline', () => {
  it('should always include native locale as ready', () => {
    const result = getAvailableLocalesForTimeline(sectionsWithTranslations, 'de');

    const native = result.find((l) => l.locale === 'de');
    expect(native).toBeDefined();
    expect(native!.ready).toBe(true);
    expect(native!.missingTts).toBe(0);
    expect(native!.missingTranslation).toBe(0);
  });

  it('should mark locale as ready when all sections have translation + TTS', () => {
    const result = getAvailableLocalesForTimeline(sectionsWithTranslations, 'de');

    const en = result.find((l) => l.locale === 'en');
    expect(en).toBeDefined();
    expect(en!.ready).toBe(true);
    expect(en!.missingTts).toBe(0);
    expect(en!.missingTranslation).toBe(0);
  });

  it('should mark locale as not ready when TTS is missing', () => {
    const result = getAvailableLocalesForTimeline(sectionsWithTranslations, 'de');

    const fr = result.find((l) => l.locale === 'fr');
    expect(fr).toBeDefined();
    expect(fr!.ready).toBe(false);
    // s1 has French translation but no TTS = 1 missing TTS
    // s2, s3 have no French translation at all = 2 missing translation (and TTS)
    expect(fr!.missingTts).toBe(3); // 1 (no TTS) + 2 (no translation = no TTS)
    expect(fr!.missingTranslation).toBe(2); // s2, s3 missing
  });

  it('should return only native locale when no translations exist', () => {
    const emptyTranslations: SectionWithTranslations[] = [
      { id: 's1', translations: {} },
      { id: 's2', translations: {} },
    ];
    const result = getAvailableLocalesForTimeline(emptyTranslations, 'de');

    expect(result).toHaveLength(1);
    expect(result[0].locale).toBe('de');
    expect(result[0].ready).toBe(true);
  });

  it('should handle sections with null translations', () => {
    const sections: SectionWithTranslations[] = [
      { id: 's1', translations: null },
      { id: 's2' },
    ];
    const result = getAvailableLocalesForTimeline(sections, 'de');

    expect(result).toHaveLength(1);
    expect(result[0].locale).toBe('de');
  });

  it('should not duplicate native locale', () => {
    // If native locale appears in translations, it should not be listed twice
    const sections: SectionWithTranslations[] = [
      {
        id: 's1',
        translations: {
          de: {
            name: 'Deutsch',
            content: 'Inhalt',
            translatedAt: '2026-02-10T10:00:00Z',
          },
          en: {
            name: 'English',
            content: 'Content',
            translatedAt: '2026-02-10T10:00:00Z',
            ttsAudio: {
              storagePath: 'fileId_x',
              audioDurationMs: 1000,
              ttsModel: 'x',
              ttsVoice: 'x',
              generatedAt: '2026-02-10T10:00:00Z',
            },
          },
        },
      },
    ];
    const result = getAvailableLocalesForTimeline(sections, 'de');

    const deEntries = result.filter((l) => l.locale === 'de');
    expect(deEntries).toHaveLength(1);
  });

  it('should count missingTranslation correctly for partially translated locales', () => {
    // Only s1 has en translation, s2 and s3 don't
    const partial: SectionWithTranslations[] = [
      {
        id: 's1',
        translations: {
          en: {
            name: 'Forest',
            content: 'Content here',
            translatedAt: '2026-02-10T10:00:00Z',
            ttsAudio: {
              storagePath: 'fileId_x',
              audioDurationMs: 1000,
              ttsModel: 'x',
              ttsVoice: 'x',
              generatedAt: '2026-02-10T10:00:00Z',
            },
          },
        },
      },
      { id: 's2', translations: {} },
      { id: 's3', translations: {} },
    ];
    const result = getAvailableLocalesForTimeline(partial, 'de');

    const en = result.find((l) => l.locale === 'en');
    expect(en!.missingTranslation).toBe(2);
    expect(en!.missingTts).toBe(2); // No translation = no TTS
    expect(en!.ready).toBe(false);
  });
});
