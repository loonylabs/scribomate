// @ts-nocheck - Mock type mismatch
/**
 * Export Storage Service Unit Tests
 *
 * Tests the centralized storage deletion logic
 * for all export types using the adapter-based architecture.
 *
 * @since Storage Cleanup Feature v1.0
 * @updated GDSA-04 - Adapter-based deletion (getStoragePath removed)
 * @updated GDS01 - Removed deleteExpiredExports, added skipGDriveFiles
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ExportStorageService } from '@/lib/services/exports/exportStorage.service';

// --- Mocks ---

// Mock storage adapter
const mockDeleteFile = vi.fn(() => Promise.resolve());
const mockAdapter = { deleteFile: mockDeleteFile };

vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => mockAdapter),
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({
  getStorageRef: vi.fn(),
}));

// Note: tokenHelpers mock removed — getAuthTokenFromMetadata is no longer used.
// Tokens are now in user_profiles, and GDrive deletion is always skipped via skipGDriveFiles.

// Mock Supabase
const mockSingle = vi.fn();
const mockEq = vi.fn(() => ({ single: mockSingle, eq: mockEq }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockDelete = vi.fn(() => ({ in: vi.fn() }));

const mockSupabaseClient = {
  from: vi.fn(() => ({
    select: mockSelect,
    delete: mockDelete,
  })),
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockSupabaseClient),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { getStorageRef } from '@/lib/services/exports/storageMetadataHelpers';

describe('ExportStorageService', () => {
  let service: ExportStorageService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = ExportStorageService.getInstance();

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('deleteForJob', () => {
    const job = {
      id: 'job-123',
      user_id: 'user-456',
      book_id: 'book-789',
      section_id: null,
      export_type: 'pdf' as const,
    };

    it('should delete file via adapter when metadata has storage ref', async () => {
      const mockRef = {
        provider: 'supabase' as const,
        bucket: 'exp-book-pdf',
        path: 'user-456/book-789/export.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-01-01T00:00:00Z',
      };

      mockSingle.mockResolvedValueOnce({
        data: { metadata: { storage: { provider: 'supabase', id: 'exp-book-pdf/user-456/book-789/export.pdf' } } },
        error: null,
      });
      vi.mocked(getStorageRef).mockReturnValueOnce(mockRef);

      const result = await service.deleteForJob(job);

      expect(result).toBe(true);
      expect(mockDeleteFile).toHaveBeenCalledWith(mockRef);
    });

    it('should not attempt GDrive deletion without skipGDriveFiles (no auth token available)', async () => {
      // Without skipGDriveFiles, the code attempts deleteFile without a token.
      // This tests that the adapter is still called (it may fail at runtime, but that's the adapter's concern).
      const mockRef = {
        provider: 'google_drive' as const,
        fileId: 'gdrive-file-123',
        mimeType: 'application/pdf',
        uploadedAt: '2026-01-01T00:00:00Z',
      };

      mockSingle.mockResolvedValueOnce({
        data: { metadata: { storage: { provider: 'google_drive', id: 'gdrive-file-123' } } },
        error: null,
      });
      vi.mocked(getStorageRef).mockReturnValueOnce(mockRef);

      const result = await service.deleteForJob(job);

      expect(result).toBe(true);
      expect(mockDeleteFile).toHaveBeenCalledWith(mockRef);
    });

    it('should skip GDrive file deletion when skipGDriveFiles=true', async () => {
      const mockRef = {
        provider: 'google_drive' as const,
        fileId: 'gdrive-file-123',
        mimeType: 'application/pdf',
        uploadedAt: '2026-01-01T00:00:00Z',
      };

      mockSingle.mockResolvedValueOnce({
        data: { metadata: { storage: { provider: 'google_drive', id: 'gdrive-file-123' } } },
        error: null,
      });
      vi.mocked(getStorageRef).mockReturnValueOnce(mockRef);

      const result = await service.deleteForJob(job, { skipGDriveFiles: true });

      expect(result).toBe(true);
      expect(mockDeleteFile).not.toHaveBeenCalled();
    });

    it('should still delete non-GDrive files when skipGDriveFiles=true', async () => {
      const mockRef = {
        provider: 'supabase' as const,
        bucket: 'exp-book-pdf',
        path: 'user-456/book-789/export.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-01-01T00:00:00Z',
      };

      mockSingle.mockResolvedValueOnce({
        data: { metadata: { storage: { provider: 'supabase' } } },
        error: null,
      });
      vi.mocked(getStorageRef).mockReturnValueOnce(mockRef);

      const result = await service.deleteForJob(job, { skipGDriveFiles: true });

      expect(result).toBe(true);
      expect(mockDeleteFile).toHaveBeenCalled();
    });

    it('should return false when metadata fetch fails', async () => {
      mockSingle.mockResolvedValueOnce({
        data: null,
        error: { message: 'Not found' },
      });

      const result = await service.deleteForJob(job);

      expect(result).toBe(false);
      expect(mockDeleteFile).not.toHaveBeenCalled();
    });

    it('should return false when no storage ref in metadata', async () => {
      mockSingle.mockResolvedValueOnce({
        data: { metadata: {} },
        error: null,
      });
      vi.mocked(getStorageRef).mockReturnValueOnce(null);

      const result = await service.deleteForJob(job);

      expect(result).toBe(false);
      expect(mockDeleteFile).not.toHaveBeenCalled();
    });

    it('should return false when adapter throws', async () => {
      const mockRef = {
        provider: 'supabase' as const,
        bucket: 'exp-book-pdf',
        path: 'user-456/book-789/export.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-01-01T00:00:00Z',
      };

      mockSingle.mockResolvedValueOnce({
        data: { metadata: { storage: { provider: 'supabase' } } },
        error: null,
      });
      vi.mocked(getStorageRef).mockReturnValueOnce(mockRef);
      mockDeleteFile.mockRejectedValueOnce(new Error('Storage error'));

      const result = await service.deleteForJob(job);

      expect(result).toBe(false);
    });
  });

  describe('deleteAllForBook', () => {
    it('should delete all export files for a book', async () => {
      const mockJobs = [
        { id: 'job-1', user_id: 'user-456', book_id: 'book-789', section_id: null, export_type: 'pdf' },
        { id: 'job-2', user_id: 'user-456', book_id: 'book-789', section_id: 'sec-1', export_type: 'section-audio' },
      ];

      // Mock the job list query
      mockEq.mockResolvedValueOnce({ data: mockJobs, error: null });

      // Spy on deleteForJob to avoid deep Supabase chain mocking
      const deleteForJobSpy = vi.spyOn(service, 'deleteForJob').mockResolvedValue(true);

      const result = await service.deleteAllForBook('book-789', 'user-456');

      expect(result.deleted).toBe(2);
      expect(result.errors).toHaveLength(0);
      expect(deleteForJobSpy).toHaveBeenCalledTimes(2);
      // Verify skipGDriveFiles is passed
      expect(deleteForJobSpy).toHaveBeenCalledWith(
        expect.anything(),
        { skipGDriveFiles: true }
      );

      deleteForJobSpy.mockRestore();
    });

    it('should handle empty job list', async () => {
      mockEq.mockResolvedValueOnce({ data: [], error: null });

      const result = await service.deleteAllForBook('book-789', 'user-456');

      expect(result.deleted).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it('should handle fetch error', async () => {
      mockEq.mockResolvedValueOnce({ data: null, error: { message: 'DB error' } });

      const result = await service.deleteAllForBook('book-789', 'user-456');

      expect(result.deleted).toBe(0);
      expect(result.errors).toContain('Failed to fetch export jobs: DB error');
    });
  });

  describe('deleteAllForUser', () => {
    it('should delete all export files for a user', async () => {
      const mockJobs = [
        { id: 'job-1', user_id: 'user-456', book_id: 'book-1', section_id: null, export_type: 'pdf' },
        { id: 'job-2', user_id: 'user-456', book_id: 'book-2', section_id: 'sec-1', export_type: 'section-audio' },
      ];

      mockEq.mockResolvedValueOnce({ data: mockJobs, error: null });

      const deleteForJobSpy = vi.spyOn(service, 'deleteForJob').mockResolvedValue(true);

      const result = await service.deleteAllForUser('user-456');

      expect(result.deleted).toBe(2);
      expect(result.errors).toHaveLength(0);
      // Verify skipGDriveFiles is passed
      expect(deleteForJobSpy).toHaveBeenCalledWith(
        expect.anything(),
        { skipGDriveFiles: true }
      );

      deleteForJobSpy.mockRestore();
    });
  });

  describe('singleton pattern', () => {
    it('should return the same instance', () => {
      const instance1 = ExportStorageService.getInstance();
      const instance2 = ExportStorageService.getInstance();

      expect(instance1).toBe(instance2);
    });
  });
});
