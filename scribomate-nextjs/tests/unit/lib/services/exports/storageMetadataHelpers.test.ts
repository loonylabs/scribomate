// tests/unit/lib/services/exports/storageMetadataHelpers.test.ts

import { describe, it, expect } from 'vitest';
import {
  getStorageRef,
  setStorageRef,
  getStorageProvider,
  setStorageTokens,
  getStorageTokens,
} from '@/lib/services/exports/storageMetadataHelpers';
import type { StorageReference } from '@/lib/storage';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

describe('storageMetadataHelpers', () => {
  describe('getStorageRef', () => {
    it('should return null for metadata without storage', () => {
      const metadata: ExportJobMetadata = {
        pdf: { page_count: 10 },
      };

      expect(getStorageRef(metadata)).toBeNull();
    });

    it('should return null for null metadata', () => {
      expect(getStorageRef(null)).toBeNull();
      expect(getStorageRef(undefined)).toBeNull();
    });

    it('should parse Supabase storage reference', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'supabase',
          id: 'exp-book-pdf/user_id/book_id/export.pdf',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
        pdf: { page_count: 10 },
      };

      const ref = getStorageRef(metadata);

      expect(ref).toEqual({
        provider: 'supabase',
        bucket: 'exp-book-pdf',
        path: 'user_id/book_id/export.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-02-06T12:00:00Z',
      });
    });

    it('should parse Google Drive storage reference', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C4d5E',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
        pdf: { page_count: 10 },
      };

      const ref = getStorageRef(metadata);

      expect(ref).toEqual({
        provider: 'google_drive',
        fileId: '1A2b3C4d5E',
        mimeType: 'application/pdf',
        uploadedAt: '2026-02-06T12:00:00Z',
      });
    });
  });

  describe('setStorageRef', () => {
    it('should set Supabase storage reference', () => {
      const metadata: ExportJobMetadata = { pdf: { page_count: 10 } };
      const ref: StorageReference = {
        provider: 'supabase',
        bucket: 'exp-book-pdf',
        path: 'user_id/book_id/export.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-02-06T12:00:00Z',
      };

      const updated = setStorageRef(metadata, ref);

      expect(updated.storage).toEqual({
        provider: 'supabase',
        id: 'exp-book-pdf/user_id/book_id/export.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-02-06T12:00:00Z',
      });
      expect('pdf' in updated && updated.pdf).toEqual({ page_count: 10 }); // Preserves existing data
    });

    it('should set Google Drive storage reference', () => {
      const metadata: ExportJobMetadata = {};
      const ref: StorageReference = {
        provider: 'google_drive',
        fileId: '1A2b3C4d5E',
        mimeType: 'application/pdf',
        uploadedAt: '2026-02-06T12:00:00Z',
      };

      const updated = setStorageRef(metadata, ref);

      expect(updated.storage).toEqual({
        provider: 'google_drive',
        id: '1A2b3C4d5E',
        mimeType: 'application/pdf',
        uploadedAt: '2026-02-06T12:00:00Z',
      });
    });
  });

  describe('getStorageProvider', () => {
    it('should return provider name', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(getStorageProvider(metadata)).toBe('google_drive');
    });

    it('should return null for missing storage', () => {
      expect(getStorageProvider({})).toBeNull();
      expect(getStorageProvider(null)).toBeNull();
    });
  });

  describe('setStorageTokens', () => {
    it('should set encrypted tokens', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      const updated = setStorageTokens(metadata, 'encrypted-token', 'encrypted-refresh');

      expect(updated.storage?._encryptedToken).toBe('encrypted-token');
      expect(updated.storage?._encryptedRefreshToken).toBe('encrypted-refresh');
    });

    it('should create storage object and set tokens when storage is undefined', () => {
      const metadata: ExportJobMetadata = {};

      const updated = setStorageTokens(metadata, 'encrypted-token', 'encrypted-refresh');

      expect(updated.storage?._encryptedToken).toBe('encrypted-token');
      expect(updated.storage?._encryptedRefreshToken).toBe('encrypted-refresh');
    });
  });

  describe('getStorageTokens', () => {
    it('should return tokens if present', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
          _encryptedToken: 'encrypted-token',
          _encryptedRefreshToken: 'encrypted-refresh',
        },
      };

      const tokens = getStorageTokens(metadata);

      expect(tokens).toEqual({
        token: 'encrypted-token',
        refreshToken: 'encrypted-refresh',
      });
    });

    it('should return null if tokens missing', () => {
      const metadata: ExportJobMetadata = {
        storage: {
          provider: 'google_drive',
          id: '1A2b3C',
          mimeType: 'application/pdf',
          uploadedAt: '2026-02-06T12:00:00Z',
        },
      };

      expect(getStorageTokens(metadata)).toBeNull();
    });

    it('should return null if storage missing', () => {
      const metadata: ExportJobMetadata = {
        pdf: { page_count: 10 },
      };

      expect(getStorageTokens(metadata)).toBeNull();
    });
  });
});
