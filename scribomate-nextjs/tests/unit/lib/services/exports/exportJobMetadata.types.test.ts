// tests/unit/lib/services/exports/exportJobMetadata.types.test.ts

import { describe, it, expect } from 'vitest';
import {
  hasStorageMetadata,
  isGoogleDriveStorage,
  isSupabaseStorage,
} from '@/lib/services/exports/exportJobMetadata.types';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

describe('exportJobMetadata type guards', () => {
  describe('hasStorageMetadata', () => {
    it('should return true if storage exists', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'supabase',
          id: 'bucket/path',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(hasStorageMetadata(metadata)).toBe(true);
    });

    it('should return false if storage missing', () => {
      expect(hasStorageMetadata({})).toBe(false);
      expect(hasStorageMetadata(null)).toBe(false);
      expect(hasStorageMetadata(undefined)).toBe(false);
    });

    it('should return false if storage is undefined', () => {
      const metadata: ExportJobMetadata = {
        pdf: { page_count: 10 },
      };

      expect(hasStorageMetadata(metadata)).toBe(false);
    });
  });

  describe('isGoogleDriveStorage', () => {
    it('should return true for google_drive provider', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(isGoogleDriveStorage(metadata)).toBe(true);
    });

    it('should return false for supabase provider', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'supabase',
          id: 'bucket/path',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(isGoogleDriveStorage(metadata)).toBe(false);
    });

    it('should return false if storage missing', () => {
      expect(isGoogleDriveStorage({})).toBe(false);
      expect(isGoogleDriveStorage(null)).toBe(false);
    });
  });

  describe('isSupabaseStorage', () => {
    it('should return true for supabase provider', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'supabase',
          id: 'bucket/path',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(isSupabaseStorage(metadata)).toBe(true);
    });

    it('should return false for google_drive provider', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(isSupabaseStorage(metadata)).toBe(false);
    });

    it('should return false if storage missing', () => {
      expect(isSupabaseStorage({})).toBe(false);
      expect(isSupabaseStorage(null)).toBe(false);
    });
  });
});
