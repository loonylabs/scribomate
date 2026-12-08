/**
 * Export Job Metadata Helpers - Unit Tests
 *
 * Tests for type-safe metadata helper functions that work with JSONB metadata.
 *
 * @since JSONB Metadata Refactoring v1.0
 */

import { describe, it, expect } from 'vitest';
import {
  createAudioMetadata,
  extractAudioMetadata,
  isAudioMetadata,
  createImageMetadata,
  extractImageMetadata,
  isImageMetadata,
  createPDFMetadata,
  extractPDFMetadata,
  isPDFMetadata,
  type AudioExportMetadata,
  type ImageExportMetadata,
  type PDFExportMetadata,
  type ExportJobMetadata,
} from '@/lib/services/exports/exportJobMetadata.types';

describe('Audio Metadata Helpers', () => {
  describe('createAudioMetadata', () => {
    it('should create valid AudioExportMetadata structure', () => {
      const result = createAudioMetadata({
        duration_ms: 5000,
        format: 'mp3',
        tts_model: 'google/tts-neural2',
        tts_voice: 'de-DE-Neural2-G',
        character_count: 500,
      });

      expect(result).toEqual({
        audio: {
          duration_ms: 5000,
          format: 'mp3',
          tts_model: 'google/tts-neural2',
          tts_voice: 'de-DE-Neural2-G',
          character_count: 500,
        },
      });
    });

    it('should handle partial data', () => {
      const result = createAudioMetadata({
        duration_ms: 3000,
        format: 'mp3',
      });

      expect(result.audio.duration_ms).toBe(3000);
      expect(result.audio.format).toBe('mp3');
      expect(result.audio.tts_model).toBeUndefined();
    });

    it('should handle empty object', () => {
      const result = createAudioMetadata({});

      expect(result).toEqual({ audio: {} });
    });
  });

  describe('extractAudioMetadata', () => {
    it('should extract audio metadata correctly', () => {
      const metadata: ExportJobMetadata = {
        audio: {
          duration_ms: 12000,
          format: 'mp3',
          tts_voice: 'de-DE-Chirp3-HD-Aoede',
          character_count: 1500,
        },
      };

      const result = extractAudioMetadata(metadata);

      expect(result).toEqual({
        duration_ms: 12000,
        format: 'mp3',
        tts_voice: 'de-DE-Chirp3-HD-Aoede',
        character_count: 1500,
      });
    });

    it('should return null for undefined input', () => {
      const result = extractAudioMetadata(undefined);
      expect(result).toBeNull();
    });

    it('should return null for null input', () => {
      const result = extractAudioMetadata(null);
      expect(result).toBeNull();
    });

    it('should return null for non-audio metadata', () => {
      const metadata: ExportJobMetadata = {
        image: {
          width: 1024,
          height: 1024,
        },
      };

      const result = extractAudioMetadata(metadata);
      expect(result).toBeNull();
    });

    it('should handle empty audio object', () => {
      const metadata: ExportJobMetadata = {
        audio: {},
      };

      const result = extractAudioMetadata(metadata);
      expect(result).toEqual({});
    });
  });

  describe('isAudioMetadata', () => {
    it('should return true for audio metadata', () => {
      const metadata: AudioExportMetadata = {
        audio: {
          duration_ms: 5000,
        },
      };

      expect(isAudioMetadata(metadata)).toBe(true);
    });

    it('should return false for image metadata', () => {
      const metadata: ImageExportMetadata = {
        image: {
          width: 1024,
        },
      };

      expect(isAudioMetadata(metadata)).toBe(false);
    });

    it('should return false for empty object', () => {
      expect(isAudioMetadata({})).toBe(false);
    });
  });
});

describe('Image Metadata Helpers', () => {
  describe('createImageMetadata', () => {
    it('should create valid ImageExportMetadata structure', () => {
      const result = createImageMetadata({
        width: 1024,
        height: 1024,
        format: 'png',
        prompt: 'A vibrant scene...',
        model: 'imagen-3.0-generate-001',
        reference_image_path: 'user-123/book-456/protagonist.png',
      });

      expect(result).toEqual({
        image: {
          width: 1024,
          height: 1024,
          format: 'png',
          prompt: 'A vibrant scene...',
          model: 'imagen-3.0-generate-001',
          reference_image_path: 'user-123/book-456/protagonist.png',
        },
      });
    });

    it('should handle partial data', () => {
      const result = createImageMetadata({
        width: 1024,
        height: 1024,
        format: 'png',
      });

      expect(result.image.width).toBe(1024);
      expect(result.image.height).toBe(1024);
      expect(result.image.prompt).toBeUndefined();
    });

    it('should handle protagonist image (no reference)', () => {
      const result = createImageMetadata({
        width: 1024,
        height: 1024,
        format: 'png',
        prompt: 'Full-body portrait...',
        // No reference_image_path for protagonist
      });

      // reference_image_path is optional and can be undefined
      expect(result.image.reference_image_path).toBeUndefined();
    });

    // R20: source field distinguishes uploaded images from AI-generated ones
    it('should include source: "upload" when provided', () => {
      const result = createImageMetadata({
        format: 'png',
        prompt: 'User upload',
        model: 'user-upload',
        source: 'upload',
      });

      expect(result.image.source).toBe('upload');
    });

    it('should include source: "generated" when provided', () => {
      const result = createImageMetadata({
        format: 'png',
        prompt: 'AI prompt',
        model: 'imagen-3.0',
        source: 'generated',
      });

      expect(result.image.source).toBe('generated');
    });

    it('should leave source undefined for legacy callers (backwards-compat)', () => {
      const result = createImageMetadata({
        format: 'png',
        prompt: 'Legacy call without source',
      });

      expect(result.image.source).toBeUndefined();
    });
  });

  describe('extractImageMetadata', () => {
    it('should extract image metadata correctly', () => {
      const metadata: ExportJobMetadata = {
        image: {
          width: 1024,
          height: 1024,
          format: 'png',
          prompt: 'A detailed illustration...',
          model: 'imagen-3.0-generate-001',
        },
      };

      const result = extractImageMetadata(metadata);

      expect(result).toEqual({
        width: 1024,
        height: 1024,
        format: 'png',
        prompt: 'A detailed illustration...',
        model: 'imagen-3.0-generate-001',
      });
    });

    it('should return null for undefined input', () => {
      const result = extractImageMetadata(undefined);
      expect(result).toBeNull();
    });

    it('should return null for null input', () => {
      const result = extractImageMetadata(null);
      expect(result).toBeNull();
    });

    it('should return null for non-image metadata', () => {
      const metadata: ExportJobMetadata = {
        audio: {
          duration_ms: 5000,
        },
      };

      const result = extractImageMetadata(metadata);
      expect(result).toBeNull();
    });
  });

  describe('isImageMetadata', () => {
    it('should return true for image metadata', () => {
      const metadata: ImageExportMetadata = {
        image: {
          width: 1024,
          height: 1024,
        },
      };

      expect(isImageMetadata(metadata)).toBe(true);
    });

    it('should return false for audio metadata', () => {
      const metadata: AudioExportMetadata = {
        audio: {
          duration_ms: 5000,
        },
      };

      expect(isImageMetadata(metadata)).toBe(false);
    });

    it('should return false for empty object', () => {
      expect(isImageMetadata({})).toBe(false);
    });
  });
});

describe('PDF Metadata Helpers', () => {
  describe('createPDFMetadata', () => {
    it('should create valid PDFExportMetadata structure', () => {
      const result = createPDFMetadata({
        page_count: 42,
        format_version: '1.7',
      });

      expect(result).toEqual({
        pdf: {
          page_count: 42,
          format_version: '1.7',
        },
      });
    });

    it('should handle partial data', () => {
      const result = createPDFMetadata({
        page_count: 10,
      });

      expect(result.pdf.page_count).toBe(10);
      expect(result.pdf.format_version).toBeUndefined();
    });
  });

  describe('extractPDFMetadata', () => {
    it('should extract PDF metadata correctly', () => {
      const metadata: ExportJobMetadata = {
        pdf: {
          page_count: 25,
          format_version: '1.7',
        },
      };

      const result = extractPDFMetadata(metadata);

      expect(result).toEqual({
        page_count: 25,
        format_version: '1.7',
      });
    });

    it('should return null for undefined input', () => {
      const result = extractPDFMetadata(undefined);
      expect(result).toBeNull();
    });

    it('should return null for null input', () => {
      const result = extractPDFMetadata(null);
      expect(result).toBeNull();
    });

    it('should return null for non-PDF metadata', () => {
      const metadata: ExportJobMetadata = {
        audio: {
          duration_ms: 5000,
        },
      };

      const result = extractPDFMetadata(metadata);
      expect(result).toBeNull();
    });
  });

  describe('isPDFMetadata', () => {
    it('should return true for PDF metadata', () => {
      const metadata: PDFExportMetadata = {
        pdf: {
          page_count: 10,
        },
      };

      expect(isPDFMetadata(metadata)).toBe(true);
    });

    it('should return false for audio metadata', () => {
      const metadata: AudioExportMetadata = {
        audio: {
          duration_ms: 5000,
        },
      };

      expect(isPDFMetadata(metadata)).toBe(false);
    });

    it('should return false for empty object', () => {
      expect(isPDFMetadata({})).toBe(false);
    });
  });
});

describe('Type Guards Edge Cases', () => {
  it('should handle metadata with multiple keys', () => {
    const metadata: ExportJobMetadata = {
      audio: {
        duration_ms: 5000,
      },
      image: {
        width: 1024,
      },
    };

    // Should be true if audio key exists (doesn't validate mutual exclusivity)
    expect(isAudioMetadata(metadata)).toBe(true);
    expect(isImageMetadata(metadata)).toBe(true);
  });

  it('should handle metadata with no known keys', () => {
    const metadata: any = {
      unknown: {
        foo: 'bar',
      },
    };

    expect(isAudioMetadata(metadata)).toBe(false);
    expect(isImageMetadata(metadata)).toBe(false);
    expect(isPDFMetadata(metadata)).toBe(false);
  });
});

describe('Metadata Extraction Default Values', () => {
  it('should use ?? null pattern for safe extraction', () => {
    const metadata: ExportJobMetadata | null = null;

    const audioDurationMs = extractAudioMetadata(metadata)?.duration_ms ?? null;
    const imageWidth = extractImageMetadata(metadata)?.width ?? null;

    expect(audioDurationMs).toBeNull();
    expect(imageWidth).toBeNull();
  });

  it('should extract values when metadata exists', () => {
    const metadata: ExportJobMetadata = {
      audio: {
        duration_ms: 12000,
        format: 'mp3',
      },
    };

    const audioDurationMs = extractAudioMetadata(metadata)?.duration_ms ?? null;
    const audioFormat = extractAudioMetadata(metadata)?.format ?? null;

    expect(audioDurationMs).toBe(12000);
    expect(audioFormat).toBe('mp3');
  });
});
