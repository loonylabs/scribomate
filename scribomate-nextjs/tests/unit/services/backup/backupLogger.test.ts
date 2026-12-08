import { describe, test, expect, vi, beforeEach } from 'vitest';

const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockSelect = vi.fn();
const mockSingle = vi.fn();
const mockEq = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table !== 'sys_backup_logs') throw new Error(`Unexpected table: ${table}`);
      return {
        insert: (data: unknown) => {
          mockInsert(data);
          return {
            select: (cols: string) => {
              mockSelect(cols);
              return { single: () => mockSingle() };
            },
          };
        },
        update: (data: unknown) => {
          mockUpdate(data);
          return {
            eq: (col: string, val: string) => {
              mockEq(col, val);
              return { error: null };
            },
          };
        },
      };
    },
  }),
}));

vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://test.supabase.co');
vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-key');

import { start, complete } from '@/lib/services/backup/backupLogger';

describe('backupLogger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSingle.mockResolvedValue({ data: { id: 'test-log-id' }, error: null });
  });

  describe('start', () => {
    test('creates a log entry with status "running"', async () => {
      const id = await start('railway');

      expect(mockInsert).toHaveBeenCalledWith({
        status: 'running',
        storage_target: 'railway',
      });
      expect(id).toBe('test-log-id');
    });

    test('throws on insert error', async () => {
      mockSingle.mockResolvedValue({ data: null, error: { message: 'DB error' } });
      await expect(start('railway')).rejects.toThrow('Failed to create backup log');
    });
  });

  describe('complete', () => {
    test('updates log entry with success status', async () => {
      await complete('test-id', {
        status: 'success',
        fileName: 'backup.dump.gpg',
        fileSizeBytes: 1024,
        durationSeconds: 5.5,
        storageTarget: 'railway',
      });

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          file_name: 'backup.dump.gpg',
          file_size_bytes: 1024,
          duration_seconds: 5.5,
        }),
      );
      expect(mockEq).toHaveBeenCalledWith('id', 'test-id');
    });

    test('updates log entry with failure status', async () => {
      await complete('test-id', {
        status: 'failure',
        durationSeconds: 1.2,
        errorMessage: 'pg_dump failed',
      });

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'failure',
          error_message: 'pg_dump failed',
        }),
      );
    });
  });
});
