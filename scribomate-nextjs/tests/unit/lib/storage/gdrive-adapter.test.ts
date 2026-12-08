// tests/unit/lib/storage/gdrive-adapter.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GoogleDriveStorageAdapter } from '@/lib/storage/gdrive-adapter';
import { StorageAdapterError } from '@/lib/storage/errors';

// Mock googleapis
const mockDriveFiles = {
  create: vi.fn(() => Promise.resolve({
    data: { id: 'mock-file-id-123' },
  })),
  delete: vi.fn(() => Promise.resolve({})),
  get: vi.fn(() => Promise.resolve({
    data: { id: 'mock-file-id-123' },
  })),
};

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: vi.fn(function() {
        return {
          setCredentials: vi.fn(),
        };
      }),
    },
    drive: vi.fn(() => ({
      files: mockDriveFiles,
    })),
  },
}));

// Mock folder manager
vi.mock('@/lib/storage/gdrive-folder-manager', () => ({
  ensureFolderStructure: vi.fn(() => Promise.resolve('mock-folder-id-456')),
}));

describe('GoogleDriveStorageAdapter', () => {
  let adapter: GoogleDriveStorageAdapter;

  beforeEach(() => {
    adapter = new GoogleDriveStorageAdapter();
  });

  describe('uploadFile', () => {
    it('should throw AUTH_REQUIRED if no token', async () => {
      const file = Buffer.from('test');
      const options = {
        fileName: 'test.pdf',
        folder: 'user_id/book_id/pdf',
        mimeType: 'application/pdf',
      };

      await expect(adapter.uploadFile(file, options)).rejects.toThrow(
        StorageAdapterError
      );
      await expect(adapter.uploadFile(file, options)).rejects.toThrow(
        'Auth token required for Google Drive uploads'
      );
    });

    it('should throw INVALID_FILE for invalid folder format', async () => {
      const file = Buffer.from('test');
      const options = {
        fileName: 'test.pdf',
        folder: 'invalid', // Missing user_id/book_id
        mimeType: 'application/pdf',
        authToken: 'mock-token',
      };

      await expect(adapter.uploadFile(file, options)).rejects.toThrow(
        'Invalid folder format: invalid'
      );
    });

    it('should upload file to GDrive successfully', async () => {
      const file = Buffer.from('test content');
      const options = {
        fileName: 'test.pdf',
        folder: 'user_id/book_id/pdf',
        mimeType: 'application/pdf',
        authToken: 'mock-token',
      };

      const ref = await adapter.uploadFile(file, options);

      expect(ref).toMatchObject({
        provider: 'google_drive',
        fileId: 'mock-file-id-123',
        mimeType: 'application/pdf',
      });
      expect(ref.uploadedAt).toBeDefined();
    });

    it('should handle nested subfolders', async () => {
      const file = Buffer.from('test content');
      const options = {
        fileName: 'section-1.png',
        folder: 'user_id/book_id/images/sections',
        mimeType: 'image/png',
        authToken: 'mock-token',
      };

      const ref = await adapter.uploadFile(file, options);

      expect(ref).toMatchObject({
        provider: 'google_drive',
        fileId: 'mock-file-id-123',
        mimeType: 'image/png',
      });
    });
  });

  describe('URL methods', () => {
    const gdriveRef = {
      provider: 'google_drive' as const,
      fileId: 'test-file-id',
      mimeType: 'application/pdf',
      uploadedAt: new Date().toISOString(),
    };
    const supabaseRef = {
      provider: 'supabase' as const,
      bucket: 'test-bucket',
      path: 'test-path',
      mimeType: 'application/pdf',
      uploadedAt: new Date().toISOString(),
    };

    // `getStreamUrl` and `getViewUrl` were removed in the re-egress
    // big-bang (2026-04). Browser-side rendering goes through the
    // `MediaRef` pipeline (`buildMediaRef` + `<GDriveImage>` /
    // `<GDriveAudio>` / `<GDriveVideo>`) which fetches blobs directly
    // from Google Drive — no Railway egress. Server-internal callers
    // use `fetchInternalProxy(buildInternalProxyUrl(fileId))`.

    describe('getDownloadUrl (Google-Drive-direct, no Railway)', () => {
      it('returns the Google-Drive-direct download URL', async () => {
        const url = await adapter.getDownloadUrl(gdriveRef);
        expect(url).toBe('https://drive.google.com/uc?id=test-file-id&export=download');
      });

      it('does not depend on appBaseUrl — direct Google URL is environment-neutral', async () => {
        const customAdapter = new GoogleDriveStorageAdapter({
          appBaseUrl: 'https://scribomate.ai',
          gdriveRootFolder: 'Scribomate',
        });
        const url = await customAdapter.getDownloadUrl(gdriveRef);
        expect(url).toBe('https://drive.google.com/uc?id=test-file-id&export=download');
      });

      it('throws INVALID_FILE for non-gdrive ref', async () => {
        await expect(adapter.getDownloadUrl(supabaseRef)).rejects.toThrow(
          'Invalid storage reference for Google Drive adapter'
        );
      });
    });
  });

  describe('deleteFile', () => {
    it('should throw AUTH_REQUIRED if no token', async () => {
      const ref = {
        provider: 'google_drive' as const,
        fileId: 'test-file-id',
        mimeType: 'application/pdf',
        uploadedAt: new Date().toISOString(),
      };

      await expect(adapter.deleteFile(ref)).rejects.toThrow('Auth token required for Google Drive deletion');
    });

    it('should delete file successfully', async () => {
      const ref = {
        provider: 'google_drive' as const,
        fileId: 'test-file-id',
        mimeType: 'application/pdf',
        uploadedAt: new Date().toISOString(),
      };

      await expect(adapter.deleteFile(ref, 'mock-token')).resolves.not.toThrow();
    });
  });

  describe('fileExists', () => {
    it('should return false if no auth token', async () => {
      const ref = {
        provider: 'google_drive' as const,
        fileId: 'test-file-id',
        mimeType: 'application/pdf',
        uploadedAt: new Date().toISOString(),
      };

      const exists = await adapter.fileExists(ref);

      expect(exists).toBe(false);
    });

    it('should return true if file exists', async () => {
      const ref = {
        provider: 'google_drive' as const,
        fileId: 'test-file-id',
        mimeType: 'application/pdf',
        uploadedAt: new Date().toISOString(),
      };

      const exists = await adapter.fileExists(ref, 'mock-token');

      expect(exists).toBe(true);
    });
  });
});
