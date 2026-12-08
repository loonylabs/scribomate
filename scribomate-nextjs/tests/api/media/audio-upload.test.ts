// @vitest-environment node
// tests/api/media/audio-upload.test.ts
//
// Node environment: this suite posts multipart bodies, and jsdom's File is
// rejected by Node's built-in undici parser. See images/upload.test.ts.
//
// Scope: the Google-Drive storage gate. The rest of the route mirrors
// /api/media/video/upload, which video-upload.test.ts covers in depth.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/media/audio/upload/route';

const mockUser = { id: 'user-123' };

const mockAdminQuery = {
  select: vi.fn(() => mockAdminQuery),
  eq: vi.fn(() => mockAdminQuery),
  single: vi.fn(),
  insert: vi.fn(() => mockAdminQuery),
};

const mockAdminClient = {
  from: vi.fn(() => mockAdminQuery),
};

vi.mock('@/lib/api', () => ({
  requireAuthWithClient: vi.fn(() => Promise.resolve({ user: mockUser, supabase: {} })),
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

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidTokenWithLiveCheck: vi.fn(async () => 'mock-gdrive-token'),
}));

const mockDriveFilesCreate = vi.fn(async () => ({ data: { id: 'gdrive-audio-123' } }));

vi.mock('googleapis', () => {
  function MockOAuth2() {
    // @ts-expect-error test mock
    this.setCredentials = vi.fn();
  }
  return {
    google: {
      auth: { OAuth2: MockOAuth2 },
      drive: vi.fn(() => ({ files: { create: mockDriveFilesCreate } })),
    },
  };
});

vi.mock('@/lib/storage/gdrive-folder-manager', () => ({
  ensureFolderStructure: vi.fn(async () => 'folder-book-123'),
  ensureLibraryFolderStructure: vi.fn(async () => 'folder-library-123'),
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({
  setStorageRef: vi.fn((metadata: unknown) => metadata),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

function audioRequest(): NextRequest {
  const formData = new FormData();
  const file = new File([new ArrayBuffer(1024)], 'clip.mp3', { type: 'audio/mpeg' });
  formData.append('file', file, file.name);
  formData.append('scope', 'global');
  formData.append('durationSeconds', '12');
  return new NextRequest('http://localhost:3000/api/media/audio/upload', {
    method: 'POST',
    body: formData,
  });
}

describe('POST /api/media/audio/upload — storage gate', () => {
  const originalEnv = process.env.NEXT_PUBLIC_STORAGE_PROVIDER;

  afterAll(() => {
    if (originalEnv !== undefined) process.env.NEXT_PUBLIC_STORAGE_PROVIDER = originalEnv;
    else delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Fresh-clone state: no provider configured → Google Drive (the only backend).
    delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    mockAdminQuery.insert.mockReturnValue({
      select: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: { id: 'job-001' }, error: null })),
      })),
    } as never);
  });

  it('uploads to Google Drive without NEXT_PUBLIC_STORAGE_PROVIDER set', async () => {
    const response = await POST(audioRequest());

    expect(response.status).toBe(200);
    expect(mockDriveFilesCreate).toHaveBeenCalledTimes(1);
  });

  it('answers 403 + X-GDrive-Reconnect when Google Drive is not connected', async () => {
    const { getValidTokenWithLiveCheck } = await import('@/lib/services/oauth/oauthTokenStorage.service');
    vi.mocked(getValidTokenWithLiveCheck).mockResolvedValueOnce(null);

    const response = await POST(audioRequest());

    expect(response.status).toBe(403);
    expect(response.headers.get('X-GDrive-Reconnect')).toBe('required');
    const body = await response.json();
    expect(body.error).toContain('reconnect Google');
    expect(mockDriveFilesCreate).not.toHaveBeenCalled();
  });
});
