// tests/unit/services/exports/userVideoMetadata.test.ts

import { describe, it, expect } from 'vitest';
import {
  isUserVideoMetadata,
  createUserVideoMetadata,
  extractUserVideoMetadata,
  type UserVideoUploadMetadata,
  type ExportJobMetadata,
} from '@/lib/services/exports/exportJobMetadata.types';

describe('UserVideoUploadMetadata', () => {
  const validInput = {
    name: 'My Outro',
    duration_seconds: 15,
    format: 'mp4',
    scope: 'global' as const,
    original_filename: 'outro.mp4',
  };

  describe('createUserVideoMetadata', () => {
    it('creates metadata with correct structure', () => {
      const metadata = createUserVideoMetadata(validInput);

      expect(metadata.userVideo).toBeDefined();
      expect(metadata.userVideo.name).toBe('My Outro');
      expect(metadata.userVideo.duration_seconds).toBe(15);
      expect(metadata.userVideo.format).toBe('mp4');
      expect(metadata.userVideo.scope).toBe('global');
      expect(metadata.userVideo.original_filename).toBe('outro.mp4');
    });

    it('creates metadata with book scope', () => {
      const metadata = createUserVideoMetadata({
        ...validInput,
        scope: 'book',
      });
      expect(metadata.userVideo.scope).toBe('book');
    });
  });

  describe('isUserVideoMetadata', () => {
    it('returns true for valid user video metadata', () => {
      const metadata = createUserVideoMetadata(validInput);
      expect(isUserVideoMetadata(metadata)).toBe(true);
    });

    it('returns false for audio metadata', () => {
      const metadata: ExportJobMetadata = {
        audio: { format: 'mp3' },
      };
      expect(isUserVideoMetadata(metadata)).toBe(false);
    });

    it('returns false for empty metadata', () => {
      const metadata: ExportJobMetadata = {} as ExportJobMetadata;
      expect(isUserVideoMetadata(metadata)).toBe(false);
    });

    it('returns false for video metadata (different key)', () => {
      const metadata: ExportJobMetadata = {
        video: { format: 'mp4', duration_seconds: 10 },
      };
      expect(isUserVideoMetadata(metadata)).toBe(false);
    });
  });

  describe('extractUserVideoMetadata', () => {
    it('extracts userVideo data from valid metadata', () => {
      const metadata = createUserVideoMetadata(validInput);
      const result = extractUserVideoMetadata(metadata);

      expect(result).not.toBeNull();
      expect(result?.name).toBe('My Outro');
      expect(result?.scope).toBe('global');
      expect(result?.duration_seconds).toBe(15);
    });

    it('returns null for null metadata', () => {
      expect(extractUserVideoMetadata(null)).toBeNull();
    });

    it('returns null for undefined metadata', () => {
      expect(extractUserVideoMetadata(undefined)).toBeNull();
    });

    it('returns null for non-user-video metadata', () => {
      const metadata: ExportJobMetadata = {
        audio: { format: 'mp3' },
      };
      expect(extractUserVideoMetadata(metadata)).toBeNull();
    });
  });
});
