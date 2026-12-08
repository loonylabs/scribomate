import { describe, test, expect, vi, beforeEach } from 'vitest';
import path from 'path';

// Mock fs/promises before import
vi.mock('fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    copyFile: vi.fn().mockResolvedValue(undefined),
    stat: vi.fn().mockResolvedValue({ size: 1024, mtimeMs: Date.now() }),
    readdir: vi.fn().mockResolvedValue([]),
    unlink: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue(Buffer.from('encrypted-data')),
  },
}));

// Mock Supabase client
const mockUpload = vi.fn().mockResolvedValue({ error: null });
const mockList = vi.fn().mockResolvedValue({ data: [], error: null });
const mockRemove = vi.fn().mockResolvedValue({ error: null });

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    storage: {
      from: vi.fn(() => ({
        upload: mockUpload,
        list: mockList,
        remove: mockRemove,
      })),
    },
  })),
}));

// Set env before imports
vi.stubEnv('BACKUP_VOLUME_PATH', '/data/backups');
vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://test.supabase.co');
vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-key');

import {
  generateFileName,
  saveToVolume,
  cleanupOldBackups,
  saveToSupabaseStorage,
  cleanupSupabaseStorage,
} from '@/lib/services/backup/storageService';
import fs from 'fs/promises';

describe('storageService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('generateFileName', () => {
    test('creates correct format', () => {
      const name = generateFileName();
      expect(name).toMatch(/^backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.dump\.gpg$/);
    });
  });

  describe('saveToVolume', () => {
    test('copies file to volume path', async () => {
      const result = await saveToVolume('/tmp/test.gpg', 'backup_2026-03-07_12-00.dump.gpg');
      const expectedDest = path.join('/data/backups', 'backup_2026-03-07_12-00.dump.gpg');

      expect(fs.mkdir).toHaveBeenCalledWith('/data/backups', { recursive: true });
      expect(fs.copyFile).toHaveBeenCalledWith('/tmp/test.gpg', expectedDest);
      expect(result).toBe(expectedDest);
    });
  });

  describe('cleanupOldBackups', () => {
    test('deletes files older than retention days', async () => {
      const oldTime = Date.now() - 10 * 24 * 60 * 60 * 1000; // 10 days ago
      vi.mocked(fs.readdir).mockResolvedValue(['old.dump.gpg', 'new.dump.gpg'] as unknown as Awaited<ReturnType<typeof fs.readdir>>);
      vi.mocked(fs.stat)
        .mockResolvedValueOnce({ mtimeMs: oldTime } as Awaited<ReturnType<typeof fs.stat>>)
        .mockResolvedValueOnce({ mtimeMs: Date.now() } as Awaited<ReturnType<typeof fs.stat>>);

      await cleanupOldBackups(7);

      expect(fs.unlink).toHaveBeenCalledTimes(1);
      expect(fs.unlink).toHaveBeenCalledWith(path.join('/data/backups', 'old.dump.gpg'));
    });

    test('skips non-.dump.gpg files', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(['readme.txt', 'backup.dump.gpg'] as unknown as Awaited<ReturnType<typeof fs.readdir>>);
      vi.mocked(fs.stat).mockResolvedValue({ mtimeMs: Date.now() } as Awaited<ReturnType<typeof fs.stat>>);

      await cleanupOldBackups(7);

      // stat called only for the .dump.gpg file
      expect(fs.stat).toHaveBeenCalledTimes(1);
    });

    test('handles missing directory gracefully', async () => {
      vi.mocked(fs.readdir).mockRejectedValue(new Error('ENOENT'));
      await expect(cleanupOldBackups(7)).resolves.not.toThrow();
    });
  });

  describe('saveToSupabaseStorage', () => {
    test('uploads file to correct bucket', async () => {
      await saveToSupabaseStorage('/tmp/test.gpg', 'backup_2026-03-07_12-00.dump.gpg');

      expect(fs.readFile).toHaveBeenCalledWith('/tmp/test.gpg');
      expect(mockUpload).toHaveBeenCalledWith(
        'backup_2026-03-07_12-00.dump.gpg',
        expect.any(Buffer),
        { contentType: 'application/octet-stream', upsert: false },
      );
    });

    test('throws on upload error', async () => {
      mockUpload.mockResolvedValueOnce({ error: { message: 'Upload failed' } });

      await expect(
        saveToSupabaseStorage('/tmp/test.gpg', 'test.dump.gpg'),
      ).rejects.toThrow('Supabase Storage upload failed: Upload failed');
    });
  });

  describe('cleanupSupabaseStorage', () => {
    test('deletes files older than retention days', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 10);

      mockList.mockResolvedValueOnce({
        data: [
          { name: 'old.dump.gpg', created_at: oldDate.toISOString() },
          { name: 'new.dump.gpg', created_at: new Date().toISOString() },
        ],
        error: null,
      });

      await cleanupSupabaseStorage(7);

      expect(mockRemove).toHaveBeenCalledWith(['old.dump.gpg']);
    });

    test('does not throw on cleanup error', async () => {
      mockList.mockResolvedValueOnce({
        data: [{ name: 'old.dump.gpg', created_at: '2020-01-01T00:00:00Z' }],
        error: null,
      });
      mockRemove.mockResolvedValueOnce({ error: { message: 'Delete failed' } });

      await expect(cleanupSupabaseStorage(7)).resolves.not.toThrow();
    });

    test('does nothing when list fails', async () => {
      mockList.mockResolvedValueOnce({ data: null, error: { message: 'List failed' } });

      await cleanupSupabaseStorage(7);

      expect(mockRemove).not.toHaveBeenCalled();
    });
  });
});
