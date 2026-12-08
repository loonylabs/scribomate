// tests/api/media/video-delete.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/media/video/delete/route';

// =============================================================================
// Mocks
// =============================================================================

const mockUser = { id: 'user-123' };

let fetchJobResult: { data: unknown; error: unknown } = { data: null, error: { message: 'Not found' } };
let updateJobResult: { error: unknown } = { error: null };

// Build a chainable query mock that always returns itself
function createChainableQuery(resolveWith: () => { data?: unknown; error: unknown }) {
  const q: any = {};
  q.select = vi.fn().mockReturnValue(q);
  q.eq = vi.fn().mockReturnValue(q);
  q.single = vi.fn(() => Promise.resolve(resolveWith()));
  return q;
}

function createUpdateQuery(resolveWith: () => { error: unknown }) {
  const q: any = {};
  q.eq = vi.fn().mockImplementation(() => {
    // Second .eq() in chain resolves the promise
    return { eq: vi.fn(() => Promise.resolve(resolveWith())) };
  });
  return q;
}

const mockAdminClient = {
  from: vi.fn((table: string) => {
    const selectQuery = createChainableQuery(() => fetchJobResult);
    const updateQuery = createUpdateQuery(() => updateJobResult);
    return {
      select: selectQuery.select,
      eq: selectQuery.eq,
      single: selectQuery.single,
      update: vi.fn(() => updateQuery),
    };
  }),
};

vi.mock('@/lib/api', () => ({
  requireAuthWithClient: vi.fn(() =>
    Promise.resolve({ user: mockUser, supabase: {} })
  ),
  errors: {
    validation: (msg: string) =>
      new Response(JSON.stringify({ error: msg }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
    notFound: (msg: string) =>
      new Response(JSON.stringify({ error: `${msg} not found` }), { status: 404, headers: { 'Content-Type': 'application/json' } }),
    internal: (msg?: string) =>
      new Response(JSON.stringify({ error: msg || 'Internal error' }), { status: 500, headers: { 'Content-Type': 'application/json' } }),
  },
  handleAPIError: vi.fn((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => mockAdminClient),
}));

const mockDeleteFile = vi.fn(() => Promise.resolve());
vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => ({
    deleteFile: mockDeleteFile,
  })),
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({
  getStorageRef: vi.fn((meta: any) => {
    if (meta?.storage?.id) {
      return { provider: 'google_drive', fileId: meta.storage.id };
    }
    return null;
  }),
  getStorageProvider: vi.fn((meta: any) => meta?.storage?.provider || null),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// =============================================================================
// Helpers
// =============================================================================

const JOB_UUID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost:3000/api/media/video/delete', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

const validVideoJob = {
  id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  export_type: 'user-video',
  file_url: 'http://proxy/video',
  user_id: 'user-123',
  metadata: {
    storage: { provider: 'google_drive', id: 'gdrive-file-123' },
    userVideo: { name: 'My Video', scope: 'global' },
  },
};

// =============================================================================
// Tests
// =============================================================================

describe('POST /api/media/video/delete', () => {
  beforeEach(() => {
    fetchJobResult = { data: null, error: { message: 'Not found' } };
    updateJobResult = { error: null };
    mockDeleteFile.mockReset().mockResolvedValue(undefined);
  });

  it('should reject invalid request body', async () => {
    const response = await POST(makeRequest({}));
    expect(response.status).toBe(400);
  });

  it('should reject non-UUID jobId', async () => {
    const response = await POST(makeRequest({ jobId: 'not-a-uuid' }));
    expect(response.status).toBe(400);
  });

  it('should return 404 when job not found', async () => {
    fetchJobResult = { data: null, error: { message: 'Not found' } };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    expect(response.status).toBe(404);
  });

  it('should reject non-video export type', async () => {
    fetchJobResult = {
      data: { ...validVideoJob, export_type: 'character-image' },
      error: null,
    };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    expect(response.status).toBe(400);
  });

  it('should reject already deleted video', async () => {
    fetchJobResult = {
      data: { ...validVideoJob, file_url: null, metadata: { deleted: true } },
      error: null,
    };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    expect(response.status).toBe(400);
  });

  it('should successfully delete a video', async () => {
    fetchJobResult = { data: validVideoJob, error: null };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.type).toBe('user-video');
    expect(body.jobId).toBe(JOB_UUID);
  });

  it('should attempt GDrive deletion via storage adapter', async () => {
    fetchJobResult = { data: validVideoJob, error: null };

    await POST(makeRequest({ jobId: JOB_UUID }));

    expect(mockDeleteFile).toHaveBeenCalled();
  });

  it('should continue soft-delete even if storage deletion fails', async () => {
    mockDeleteFile.mockRejectedValueOnce(new Error('GDrive auth expired'));
    fetchJobResult = { data: validVideoJob, error: null };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    expect(response.status).toBe(200);
  });

  it('should work for moment-video type', async () => {
    fetchJobResult = {
      data: {
        ...validVideoJob,
        export_type: 'moment-video',
        metadata: {
          storage: { provider: 'google_drive', id: 'gdrive-file-456' },
          video: { duration_seconds: 30, section_id: 's1', moment_id: 'm1' },
        },
      },
      error: null,
    };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.type).toBe('moment-video');
  });

  it('should work for story-video type', async () => {
    fetchJobResult = {
      data: {
        ...validVideoJob,
        export_type: 'story-video',
        metadata: {
          storage: { provider: 'google_drive', id: 'gdrive-file-789' },
          storyVideo: { duration_seconds: 120 },
        },
      },
      error: null,
    };

    const response = await POST(makeRequest({ jobId: JOB_UUID }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.type).toBe('story-video');
  });
});
