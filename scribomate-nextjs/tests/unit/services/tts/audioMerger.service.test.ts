/**
 * AudioMergerService Unit Tests
 *
 * Tests for audio buffer merging logic used in TTS audio generation.
 *
 * @since TTS Chunking Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Added validation tests
 */

import { describe, it, expect } from 'vitest';
import {
  AudioMergerService,
  audioMergerService,
} from '@/lib/services/tts/audioMerger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';

describe('AudioMergerService', () => {
  describe('mergeBuffers', () => {
    it('should merge multiple buffers into one', () => {
      const buffer1 = Buffer.from([0xff, 0xfb, 0x90, 0x00]); // MP3 frame sync
      const buffer2 = Buffer.from([0xff, 0xfb, 0x90, 0x01]);
      const buffer3 = Buffer.from([0xff, 0xfb, 0x90, 0x02]);

      const result = audioMergerService.mergeBuffers([buffer1, buffer2, buffer3]);

      expect(result.chunkCount).toBe(3);
      expect(result.totalSize).toBeGreaterThan(0);
      expect(result.buffer).toBeInstanceOf(Buffer);
    });

    it('should return single buffer unchanged', () => {
      const singleBuffer = Buffer.from([0xff, 0xfb, 0x90, 0x00, 0x01, 0x02]);

      const result = audioMergerService.mergeBuffers([singleBuffer]);

      expect(result.chunkCount).toBe(1);
      expect(result.buffer.length).toBeGreaterThanOrEqual(singleBuffer.length);
    });

    it('should throw error for empty buffer array', () => {
      expect(() => audioMergerService.mergeBuffers([])).toThrow(
        'No audio buffers provided'
      );
    });

    it('should throw error for invalid MP3 buffer (input validation)', () => {
      const invalidBuffer = Buffer.from([0x00, 0x01, 0x02, 0x03]); // Not valid MP3

      expect(() => audioMergerService.mergeBuffers([invalidBuffer])).toThrow(
        'Invalid MP3 buffer'
      );
    });

    it('should throw error when one buffer in array is invalid', () => {
      const validBuffer = Buffer.from([0xff, 0xfb, 0x90, 0x00]); // Valid MP3 sync
      const invalidBuffer = Buffer.from([0x00, 0x01, 0x02, 0x03]); // Invalid

      expect(() => audioMergerService.mergeBuffers([validBuffer, invalidBuffer])).toThrow(
        'Invalid MP3 buffer at index 1'
      );
    });

    it('should process buffers with ID3 header (valid format)', () => {
      const buffer1 = Buffer.from([0x49, 0x44, 0x33, 0x00]); // ID3 header (valid)
      const buffer2 = Buffer.from([0xff, 0xfb, 0x90, 0x00]); // MP3 sync (valid)

      // Should not throw because both formats are valid MP3
      const result = audioMergerService.mergeBuffers([buffer1, buffer2]);

      expect(result.chunkCount).toBe(2);
      expect(result.buffer).toBeInstanceOf(Buffer);
    });

    it('should process buffers without stripping when disabled', () => {
      const buffer1 = Buffer.from([0x49, 0x44, 0x33, 0x00]); // ID3 header
      const buffer2 = Buffer.from([0xff, 0xfb, 0x90, 0x00]); // MP3 sync

      const result = audioMergerService.mergeBuffers([buffer1, buffer2], { stripId3Tags: false });

      // Without stripping, size should be exactly the sum
      expect(result.totalSize).toBe(buffer1.length + buffer2.length);
    });

    it('should add output tags when specified', () => {
      const buffer1 = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
      const buffer2 = Buffer.from([0xff, 0xfb, 0x90, 0x01]);

      const result = audioMergerService.mergeBuffers([buffer1, buffer2], {
        outputTags: {
          title: 'Test Title',
          artist: 'Test Artist',
        },
      });

      // With tags added, size should be larger
      expect(result.totalSize).toBeGreaterThan(buffer1.length + buffer2.length);
      expect(result.chunkCount).toBe(2);
    });

    it('should preserve total size correctly', () => {
      // Create valid MP3 buffers with frame sync header (0xff 0xfb)
      const buffer1 = Buffer.alloc(1000);
      buffer1[0] = 0xff;
      buffer1[1] = 0xfb;

      const buffer2 = Buffer.alloc(2000);
      buffer2[0] = 0xff;
      buffer2[1] = 0xfb;

      const buffer3 = Buffer.alloc(500);
      buffer3[0] = 0xff;
      buffer3[1] = 0xfb;

      const result = audioMergerService.mergeBuffers([buffer1, buffer2, buffer3]);

      // Size should be at least the sum (might be more with tags)
      expect(result.totalSize).toBeGreaterThanOrEqual(3500);
    });
  });

  describe('validateMp3Buffer', () => {
    it('should validate buffer with ID3v2 header', () => {
      // ID3v2 header starts with "ID3"
      const id3Buffer = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);

      expect(audioMergerService.validateMp3Buffer(id3Buffer)).toBe(true);
    });

    it('should validate buffer with MP3 frame sync', () => {
      // MP3 frame sync: 0xFF followed by 0xE0 or higher
      const mp3Buffer = Buffer.from([0xff, 0xfb, 0x90, 0x00]);

      expect(audioMergerService.validateMp3Buffer(mp3Buffer)).toBe(true);
    });

    it('should reject buffer with invalid header', () => {
      const invalidBuffer = Buffer.from([0x00, 0x01, 0x02, 0x03]);

      expect(audioMergerService.validateMp3Buffer(invalidBuffer)).toBe(false);
    });

    it('should reject empty buffer', () => {
      const emptyBuffer = Buffer.alloc(0);

      expect(audioMergerService.validateMp3Buffer(emptyBuffer)).toBe(false);
    });

    it('should reject buffer smaller than 4 bytes', () => {
      const tinyBuffer = Buffer.from([0xff, 0xfb]);

      expect(audioMergerService.validateMp3Buffer(tinyBuffer)).toBe(false);
    });

    it('should reject null/undefined buffer', () => {
      expect(audioMergerService.validateMp3Buffer(null as any)).toBe(false);
      expect(audioMergerService.validateMp3Buffer(undefined as any)).toBe(false);
    });
  });

  describe('estimateDuration', () => {
    it('should estimate duration based on file size', () => {
      // 128 kbps = 16 KB/s
      // 160 KB file = 10 seconds = 10000 ms
      const totalBytes = 160 * 1024; // 160 KB
      const bitrateKbps = 128;

      const durationMs = audioMergerService.estimateDuration(totalBytes, bitrateKbps);

      // (160 * 1024 * 8) / 128 = 10240 ms
      expect(durationMs).toBe(10240);
    });

    it('should use default bitrate from config', () => {
      const totalBytes = 16000; // 16 KB
      const durationMs = audioMergerService.estimateDuration(totalBytes);

      // Default bitrate should come from config
      const expectedDuration = Math.round((totalBytes * 8) / EXPORT_CONFIG.tts.defaultBitrate);
      expect(durationMs).toBe(expectedDuration);
    });

    it('should handle different bitrates', () => {
      const totalBytes = 32000; // 32 KB

      const duration64 = audioMergerService.estimateDuration(totalBytes, 64);
      const duration128 = audioMergerService.estimateDuration(totalBytes, 128);
      const duration256 = audioMergerService.estimateDuration(totalBytes, 256);

      // Lower bitrate = longer duration for same size
      expect(duration64).toBeGreaterThan(duration128);
      expect(duration128).toBeGreaterThan(duration256);
    });
  });
});

describe('generateSilence', () => {
  it('should generate silence buffer of specified duration', () => {
    const durationMs = 2000; // 2 seconds
    const silenceBuffer = audioMergerService.generateSilence(durationMs);

    // Should return a buffer
    expect(silenceBuffer).toBeInstanceOf(Buffer);

    // Should have non-zero size (exact size depends on implementation)
    expect(silenceBuffer.length).toBeGreaterThan(0);
  });

  it('should return empty buffer for zero or negative duration', () => {
    expect(audioMergerService.generateSilence(0).length).toBe(0);
    expect(audioMergerService.generateSilence(-100).length).toBe(0);
  });

  it('should scale proportionally with duration', () => {
    const silence1s = audioMergerService.generateSilence(1000);
    const silence2s = audioMergerService.generateSilence(2000);
    const silence4s = audioMergerService.generateSilence(4000);

    // 2s should be approximately 2x the size of 1s
    expect(silence2s.length / silence1s.length).toBeCloseTo(2, 0);
    // 4s should be approximately 4x the size of 1s
    expect(silence4s.length / silence1s.length).toBeCloseTo(4, 0);
  });
});

describe('audioMergerService singleton', () => {
  it('should be an AudioMergerService instance', () => {
    expect(audioMergerService).toBeInstanceOf(AudioMergerService);
  });

  it('should be reusable for multiple merges', () => {
    // All buffers must have valid MP3 frame sync (0xff 0xfb) at start
    const result1 = audioMergerService.mergeBuffers([
      Buffer.from([0xff, 0xfb, 0x90, 0x00]),
      Buffer.from([0xff, 0xfb, 0x90, 0x01]),
    ]);

    const result2 = audioMergerService.mergeBuffers([
      Buffer.from([0xff, 0xfb, 0x90, 0x00]),
      Buffer.from([0xff, 0xfb, 0x90, 0x01]),
      Buffer.from([0xff, 0xfb, 0x90, 0x02]),
    ]);

    expect(result1.chunkCount).toBe(2);
    expect(result2.chunkCount).toBe(3);
  });
});
