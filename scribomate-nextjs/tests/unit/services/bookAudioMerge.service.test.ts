/**
 * BookAudioMergeService Unit Tests
 *
 * Tests for the book audio merge functionality used in full-book audio export.
 * Note: Most methods require database/storage access, so we focus on
 * pure logic methods that can be tested without mocking.
 *
 * @since Audio/Export Refactoring v1.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BookAudioMergeService } from '@/lib/services/bookAudioMerge.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { ttsWrapperService } from '@/lib/services/tts/ttsWrapper.service';

// Mock external collaborators so the test only exercises mergeBookAudio's
// own branch logic. Header-mode is the contract under test.
vi.mock('@/lib/services/tts/ttsWrapper.service', () => ({
  ttsWrapperService: {
    synthesize: vi.fn(() =>
      Promise.resolve({
        buffer: Buffer.from('tts'),
        durationMs: 1000,
        audioDurationMs: 1000,
        characterCount: 50,
      }),
    ),
  },
}));

vi.mock('@/lib/services/tts/audioMerger.service', () => ({
  audioMergerService: {
    generateSilence: vi.fn(() => Buffer.from('silence')),
    mergeBuffers: vi.fn(() => ({
      buffer: Buffer.from('merged'),
      totalSize: 1024,
      chunkCount: 1,
    })),
    estimateDuration: vi.fn(() => 60000),
  },
}));

describe('BookAudioMergeService', () => {
  // Access private methods via prototype for testing
  const service = new BookAudioMergeService();
  const formatHeaderText = (service as any).formatHeaderText.bind(service);

  describe('formatHeaderText', () => {
    it('formats German header correctly', () => {
      const result = formatHeaderText(1, 'Einleitung', 'de');

      expect(result).toBe('Abschnitt 1 - Einleitung');
    });

    it('formats English header correctly', () => {
      const result = formatHeaderText(1, 'Introduction', 'en');

      expect(result).toBe('Section 1 - Introduction');
    });

    it('handles section numbers correctly', () => {
      expect(formatHeaderText(1, 'First', 'de')).toBe('Abschnitt 1 - First');
      expect(formatHeaderText(5, 'Fifth', 'de')).toBe('Abschnitt 5 - Fifth');
      expect(formatHeaderText(10, 'Tenth', 'en')).toBe('Section 10 - Tenth');
      expect(formatHeaderText(99, 'Last', 'en')).toBe('Section 99 - Last');
    });

    it('handles special characters in titles', () => {
      const germanTitle = 'Der große Bär';
      const result = formatHeaderText(1, germanTitle, 'de');

      // toBe already verifies the full string including special characters
      expect(result).toBe('Abschnitt 1 - Der große Bär');
    });

    it('handles empty title', () => {
      const result = formatHeaderText(1, '', 'de');

      expect(result).toBe('Abschnitt 1 - ');
    });

    it('handles long titles', () => {
      const longTitle = 'This is a very long section title that goes on and on';
      const result = formatHeaderText(1, longTitle, 'en');

      expect(result).toBe('Section 1 - This is a very long section title that goes on and on');
    });
  });

  describe('EXPORT_CONFIG integration', () => {
    it('falls back to a Gemini default voice when no per-book pick exists', () => {
      // Default voice is the same one section-audio uses, so the user gets
      // a consistent experience the first time they generate book audio.
      expect(EXPORT_CONFIG.bookAudio.defaultHeaderVoice).toBe('Aoede');
    });

    it('uses the Gemini single-voice model for headers', () => {
      // The wrapper switches to VERTEX_AI when this exact model id is passed,
      // so the constant must match `DIALOG_TTS_MODEL`.
      expect(EXPORT_CONFIG.bookAudio.headerTtsModel).toBe('gemini-3.8-flash-lite-tts');
    });

    it('has fixed credits configured for book audio', () => {
      expect(EXPORT_CONFIG.pricing.bookAudio.fixedCredits).toBe(1000);
    });
  });

  describe('BookLanguage type', () => {
    it('supports de and en languages', () => {
      // Test that both languages produce valid output
      expect(formatHeaderText(1, 'Test', 'de')).toContain('Abschnitt');
      expect(formatHeaderText(1, 'Test', 'en')).toContain('Section');
    });
  });
});

describe('BookAudioMerge integration with config', () => {
  it('storage multiplier is applied correctly', () => {
    const baseCredits = 1000;
    const multiplier = EXPORT_CONFIG.pricing.mp3.storageMultiplier;

    const totalCredits = baseCredits * multiplier;

    expect(totalCredits).toBeCloseTo(910, 6); // 1000 * 0.91 (Flash-Lite price offset, see exports.config.ts)
  });
});

describe('mergeBookAudio header-mode branching', () => {
  // The DB-touching helpers are private. We stub them per-test so the only
  // surface we exercise is the loop in mergeBookAudio itself — which is
  // exactly the code path that diverges between the two header modes.
  function buildService(sectionCount: number): BookAudioMergeService {
    const service = new BookAudioMergeService();
    const sections = Array.from({ length: sectionCount }, (_, i) => ({
      id: `section-${i + 1}`,
      name: `Section ${i + 1}`,
      sectionOrder: i + 1,
      audioPath: `path-${i + 1}`,
    }));

    vi.spyOn(service as any, 'createServiceClient').mockReturnValue({});
    vi.spyOn(service as any, 'getBookTitle').mockResolvedValue('My Book');
    vi.spyOn(service as any, 'getBookLanguage').mockResolvedValue('de');
    vi.spyOn(service as any, 'getSectionsWithAudio').mockResolvedValue(sections);
    vi.spyOn(service as any, 'getSectionsWithTranslatedAudio').mockResolvedValue(sections);
    vi.spyOn(service as any, 'downloadSectionAudio').mockResolvedValue(Buffer.from('section-audio'));

    return service;
  }

  beforeEach(() => {
    vi.mocked(ttsWrapperService.synthesize).mockClear();
  });

  it('with-section-headers: synthesizes book title + one header per section', async () => {
    const service = buildService(3);

    await service.mergeBookAudio('book-1', 'user-1', 'de', 'Aoede', 'with-section-headers');

    // 1 book title + 3 section headers = 4 TTS calls
    expect(ttsWrapperService.synthesize).toHaveBeenCalledTimes(4);
  });

  it('title-only: synthesizes only the book title regardless of section count', async () => {
    const service = buildService(3);

    await service.mergeBookAudio('book-1', 'user-1', 'de', 'Aoede', 'title-only');

    // Only the book title is spoken; sections are concatenated raw.
    expect(ttsWrapperService.synthesize).toHaveBeenCalledTimes(1);
  });

  it('passes the user-picked voice and the configured Gemini model to the wrapper', async () => {
    const service = buildService(1);

    await service.mergeBookAudio('book-1', 'user-1', 'de', 'Charon', 'title-only');

    expect(ttsWrapperService.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        voice: 'Charon',
        modelName: EXPORT_CONFIG.bookAudio.headerTtsModel,
      }),
    );
  });
});

