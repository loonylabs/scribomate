// @ts-nocheck - Mock type mismatch
/**
 * Export Job Lookup Tests
 *
 * Tests findJobByStoragePath, buildJobLookupMap, and resolveProxyUrl
 * helpers used by all GDrive-aware code paths.
 *
 * @since GDS03 — Fix GDrive-Broken Code Paths
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock storage adapter — resolveProxyUrl now uses getViewUrl (matches semantics: image/file display)
const mockGetViewUrl = vi.fn(() => Promise.resolve('http://127.0.0.1:3000/api/storage/proxy?id=file-123&provider=google_drive'));
const mockAdapter = { getViewUrl: mockGetViewUrl };

vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => mockAdapter),
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
  };
});

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  findJobByStoragePath,
  buildJobLookupMap,
  resolveJobImageFileId,
} from '@/lib/services/exports/exportJobLookup';

// --- Helpers ---

function createMockSupabase(queryResult: { data: any; error: any }) {
  const mockMaybeSingle = vi.fn(() => Promise.resolve(queryResult));
  const mockLimit = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockOrder = vi.fn(() => ({ limit: mockLimit }));
  const mockFilter = vi.fn(() => ({ order: mockOrder }));
  const mockEqStatus = vi.fn(() => ({ filter: mockFilter }));
  const mockEqUserId = vi.fn(() => ({ eq: mockEqStatus }));
  const mockSelect = vi.fn(() => ({ eq: mockEqUserId }));

  return {
    from: vi.fn(() => ({ select: mockSelect })),
    _mockSelect: mockSelect,
    _mockFilter: mockFilter,
    _mockMaybeSingle: mockMaybeSingle,
  };
}

function createMockSupabaseForBatch(queryResult: { data: any; error: any }) {
  const mockLimit = vi.fn(() => Promise.resolve(queryResult));
  const mockOrder = vi.fn(() => ({ limit: mockLimit }));
  const mockIn = vi.fn(() => ({ order: mockOrder }));
  const mockEqStatus = vi.fn(() => ({ in: mockIn }));
  const mockEqBookId = vi.fn(() => ({ eq: mockEqStatus }));
  const mockEqUserId = vi.fn(() => ({ eq: mockEqBookId }));
  const mockSelect = vi.fn(() => ({ eq: mockEqUserId }));

  return {
    from: vi.fn(() => ({ select: mockSelect })),
  };
}

const GDRIVE_METADATA = {
  storage: {
    provider: 'google_drive',
    id: 'gdrive-file-abc',
    mimeType: 'image/png',
    uploadedAt: '2026-03-01T00:00:00Z',
  },
  image: {
    storage_path: 'user1/book1/sections/sec1/moments/mom1.png',
  },
};

const MOCK_JOB = {
  id: 'job-1',
  export_type: 'section-image',
  metadata: GDRIVE_METADATA,
};

// --- Tests ---

describe('findJobByStoragePath', () => {
  it('should return job when found', async () => {
    const supabase = createMockSupabase({ data: MOCK_JOB, error: null });

    const result = await findJobByStoragePath(
      supabase as any,
      'user1/book1/sections/sec1/moments/mom1.png',
      'user-1'
    );

    expect(result).toEqual(MOCK_JOB);
    expect(supabase.from).toHaveBeenCalledWith('sys_jobs_export');
  });

  it('should return null when no job found', async () => {
    const supabase = createMockSupabase({ data: null, error: null });

    const result = await findJobByStoragePath(
      supabase as any,
      'nonexistent/path',
      'user-1'
    );

    expect(result).toBeNull();
  });

  it('should return null on query error', async () => {
    const supabase = createMockSupabase({
      data: null,
      error: { message: 'DB error' },
    });

    const result = await findJobByStoragePath(
      supabase as any,
      'some/path',
      'user-1'
    );

    expect(result).toBeNull();
  });
});

describe('buildJobLookupMap', () => {
  it('should build map from storage paths', async () => {
    const jobs = [
      {
        id: 'job-1',
        export_type: 'section-image',
        metadata: {
          storage: { provider: 'google_drive', id: 'file-1', mimeType: 'image/png', uploadedAt: '' },
          image: { storage_path: 'path/1.png' },
        },
      },
      {
        id: 'job-2',
        export_type: 'section-image',
        metadata: {
          storage: { provider: 'google_drive', id: 'file-2', mimeType: 'image/png', uploadedAt: '' },
          image: { storage_path: 'path/2.png' },
        },
      },
    ];

    const supabase = createMockSupabaseForBatch({ data: jobs, error: null });

    const map = await buildJobLookupMap(
      supabase as any,
      'book-1',
      'user-1',
      ['section-image']
    );

    expect(map.size).toBe(2);
    expect(map.get('path/1.png')?.id).toBe('job-1');
    expect(map.get('path/2.png')?.id).toBe('job-2');
  });

  it('should return empty map on error', async () => {
    const supabase = createMockSupabaseForBatch({
      data: null,
      error: { message: 'DB error' },
    });

    const map = await buildJobLookupMap(
      supabase as any,
      'book-1',
      'user-1',
      ['section-image']
    );

    expect(map.size).toBe(0);
  });

  it('should keep first job when duplicates exist (newest wins)', async () => {
    const jobs = [
      {
        id: 'newer-job',
        export_type: 'section-image',
        metadata: {
          storage: { provider: 'google_drive', id: 'file-new', mimeType: 'image/png', uploadedAt: '' },
          image: { storage_path: 'path/1.png' },
        },
      },
      {
        id: 'older-job',
        export_type: 'section-image',
        metadata: {
          storage: { provider: 'google_drive', id: 'file-old', mimeType: 'image/png', uploadedAt: '' },
          image: { storage_path: 'path/1.png' },
        },
      },
    ];

    const supabase = createMockSupabaseForBatch({ data: jobs, error: null });

    const map = await buildJobLookupMap(
      supabase as any,
      'book-1',
      'user-1',
      ['section-image']
    );

    // Should keep the first (newest due to ORDER BY created_at DESC)
    expect(map.get('path/1.png')?.id).toBe('newer-job');
  });
});

describe('resolveJobImageFileId', () => {
  it('returns the bare GDrive fileId for a GDrive job', () => {
    const fileId = resolveJobImageFileId(MOCK_JOB as any);
    expect(fileId).toBe('gdrive-file-abc');
  });

  it('returns null when metadata has no storage ref', () => {
    const job = {
      id: 'job-no-storage',
      export_type: 'section-image',
      metadata: { image: { storage_path: 'some/path' } },
    };
    expect(resolveJobImageFileId(job as any)).toBeNull();
  });

  it('returns null for non-GDrive providers', () => {
    const job = {
      id: 'supabase-job',
      export_type: 'section-image',
      metadata: { storage: { provider: 'supabase', id: 'bucket/path', mimeType: 'image/png', uploadedAt: '2026-01-01' } },
    };
    expect(resolveJobImageFileId(job as any)).toBeNull();
  });
});
