/**
 * Tests for TranslatedSectionAudioExportMetadata
 *
 * @since Per-Language TTS (TR03)
 */

import { describe, it, expect } from 'vitest';
import {
  createTranslatedSectionAudioMetadata,
  isTranslatedSectionAudioMetadata,
  type ExportJobMetadata,
} from '@/lib/services/exports/exportJobMetadata.types';

describe('TranslatedSectionAudioExportMetadata', () => {
  describe('createTranslatedSectionAudioMetadata', () => {
    it('should create metadata with all fields', () => {
      const metadata = createTranslatedSectionAudioMetadata({
        targetLocale: 'en',
        ttsModel: 'google/tts-chirp3',
        ttsVoice: 'en-US-Chirp3-HD-Aoede',
        sectionsProcessed: 5,
        totalCharacters: 12345,
        totalAudioDurationMs: 180000,
      });

      expect(metadata.translatedAudio.targetLocale).toBe('en');
      expect(metadata.translatedAudio.ttsModel).toBe('google/tts-chirp3');
      expect(metadata.translatedAudio.ttsVoice).toBe('en-US-Chirp3-HD-Aoede');
      expect(metadata.translatedAudio.sectionsProcessed).toBe(5);
      expect(metadata.translatedAudio.totalCharacters).toBe(12345);
      expect(metadata.translatedAudio.totalAudioDurationMs).toBe(180000);
    });
  });

  describe('isTranslatedSectionAudioMetadata', () => {
    it('should return true for valid translated audio metadata', () => {
      const metadata = createTranslatedSectionAudioMetadata({
        targetLocale: 'en',
        ttsModel: 'google/tts-chirp3',
        ttsVoice: 'en-US-Chirp3-HD-Aoede',
        sectionsProcessed: 3,
        totalCharacters: 5000,
        totalAudioDurationMs: 60000,
      });

      expect(isTranslatedSectionAudioMetadata(metadata)).toBe(true);
    });

    it('should return false for audio metadata', () => {
      const metadata: ExportJobMetadata = {
        audio: {
          duration_ms: 1000,
          format: 'mp3',
        },
      };

      expect(isTranslatedSectionAudioMetadata(metadata)).toBe(false);
    });

    it('should return false for translation metadata', () => {
      const metadata: ExportJobMetadata = {
        translation: {
          sourceLocale: 'de',
          targetLocale: 'en',
          sectionsTranslated: 3,
          totalCharacters: 5000,
          model: 'gemini-2.5-flash',
        },
      };

      expect(isTranslatedSectionAudioMetadata(metadata)).toBe(false);
    });

    it('should return false for empty metadata', () => {
      const metadata: ExportJobMetadata = {};
      expect(isTranslatedSectionAudioMetadata(metadata)).toBe(false);
    });
  });
});
