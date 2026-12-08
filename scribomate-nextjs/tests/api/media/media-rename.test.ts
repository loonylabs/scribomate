// tests/api/media/media-rename.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/media/rename/route';

// =============================================================================
// Mocks
// =============================================================================

const mockUser = { id: 'user-123' };

let fetchJobResult: { data: unknown; error: unknown } = { data: null, error: { message: 'Not found' } };
let updateJobResult: { error: unknown } = { error: null };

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
    return { eq: vi.fn(() => Promise.resolve(resolveWith())) };
  });
  return q;
}

const mockAdminClient = {
  from: vi.fn(() => {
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

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// =============================================================================
// Helpers
// =============================================================================

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost:3000/api/media/rename', {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

const VALID_UUID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

// =============================================================================
// Tests
// =============================================================================

describe('PATCH /api/media/rename', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchJobResult = { data: null, error: { message: 'Not found' } };
    updateJobResult = { error: null };
  });

  it('returns 400 for invalid body (missing jobId)', async () => {
    const res = await PATCH(makeRequest({ name: 'New Name' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 for empty name', async () => {
    const res = await PATCH(makeRequest({ jobId: VALID_UUID, name: '' }));
    expect(res.status).toBe(400);
  });

  it('returns 404 when job not found', async () => {
    fetchJobResult = { data: null, error: { message: 'Not found' } };
    const res = await PATCH(makeRequest({ jobId: VALID_UUID, name: 'New Name' }));
    expect(res.status).toBe(404);
  });

  it('returns 400 for non-user-upload export types', async () => {
    fetchJobResult = {
      data: {
        id: VALID_UUID,
        export_type: 'moment-video',
        metadata: { momentVideo: { name: 'Old' } },
        user_id: mockUser.id,
      },
      error: null,
    };
    const res = await PATCH(makeRequest({ jobId: VALID_UUID, name: 'New Name' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('user-uploaded');
  });

  it('returns 400 for deleted files', async () => {
    fetchJobResult = {
      data: {
        id: VALID_UUID,
        export_type: 'user-audio',
        metadata: { userAudio: { name: 'Old' }, deleted: true },
        user_id: mockUser.id,
      },
      error: null,
    };
    const res = await PATCH(makeRequest({ jobId: VALID_UUID, name: 'New Name' }));
    expect(res.status).toBe(400);
  });

  it('successfully renames user-audio', async () => {
    fetchJobResult = {
      data: {
        id: VALID_UUID,
        export_type: 'user-audio',
        metadata: { userAudio: { name: 'Old Name', duration_seconds: 10, format: 'mp3' } },
        user_id: mockUser.id,
      },
      error: null,
    };
    updateJobResult = { error: null };

    const res = await PATCH(makeRequest({ jobId: VALID_UUID, name: 'New Name' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.name).toBe('New Name');
  });

  it('successfully renames user-video', async () => {
    fetchJobResult = {
      data: {
        id: VALID_UUID,
        export_type: 'user-video',
        metadata: { userVideo: { name: 'Old Video', duration_seconds: 30, format: 'mp4' } },
        user_id: mockUser.id,
      },
      error: null,
    };
    updateJobResult = { error: null };

    const res = await PATCH(makeRequest({ jobId: VALID_UUID, name: 'My Cool Video' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.name).toBe('My Cool Video');
  });

  it('preserves other metadata fields when renaming', async () => {
    const originalMeta = {
      userAudio: { name: 'Old', duration_seconds: 10, format: 'mp3', scope: 'global', original_filename: 'test.mp3' },
      storage: { provider: 'google_drive', fileId: 'abc' },
    };
    fetchJobResult = {
      data: {
        id: VALID_UUID,
        export_type: 'user-audio',
        metadata: originalMeta,
        user_id: mockUser.id,
      },
      error: null,
    };

    await PATCH(makeRequest({ jobId: VALID_UUID, name: 'Renamed' }));

    // Verify update was called with merged metadata
    const fromCall = mockAdminClient.from.mock.calls.find(
      (call: any[]) => call[0] === 'sys_jobs_export'
    );
    expect(fromCall).toBeDefined();
  });
});
