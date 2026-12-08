// @vitest-environment node
// tests/api/media/video-upload.test.ts
//
// Node environment: this suite posts multipart bodies, and jsdom's File is
// rejected by Node's built-in undici parser. See images/upload.test.ts.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/media/video/upload/route';

// =============================================================================
// Mocks
// =============================================================================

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
  requireAuthWithClient: vi.fn(() =>
    Promise.resolve({
      user: mockUser,
      supabase: {},
    })
  ),
  handleAPIError: vi.fn((error: unknown, _context: unknown) => {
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

const mockDriveFilesCreate = vi.fn(async () => ({
  data: { id: 'gdrive-file-123' },
}));

vi.mock('googleapis', () => {
  function MockOAuth2() {
    // @ts-expect-error test mock
    this.setCredentials = vi.fn();
  }
  return {
    google: {
      auth: { OAuth2: MockOAuth2 },
      drive: vi.fn(() => ({
        files: { create: mockDriveFilesCreate },
      })),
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
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// =============================================================================
// Helpers
// =============================================================================

function createFormDataRequest(
  fields: Record<string, string | File>
): NextRequest {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof File) {
      formData.append(key, value, value.name);
    } else {
      formData.append(key, value);
    }
  }

  return new NextRequest('http://localhost:3000/api/media/video/upload', {
    method: 'POST',
    body: formData,
  });
}

function createTestFile(
  name = 'test.mp4',
  type = 'video/mp4',
  sizeBytes = 1024
): File {
  const buffer = new ArrayBuffer(sizeBytes);
  return new File([buffer], name, { type });
}

// =============================================================================
// Tests
// =============================================================================

describe('POST /api/media/video/upload', () => {
  const originalEnv = process.env.NEXT_PUBLIC_STORAGE_PROVIDER;

  afterAll(() => {
    if (originalEnv !== undefined) {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = originalEnv;
    } else {
      delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Fresh-clone state: no provider configured → Google Drive (the only backend).
    delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;

    // Default: book ownership check passes
    mockAdminQuery.single.mockResolvedValue({
      data: { id: 'book-456' },
      error: null,
    });

    // Default: job insert succeeds
    mockAdminQuery.insert.mockReturnValue({
      select: vi.fn(() => ({
        single: vi.fn(() =>
          Promise.resolve({ data: { id: 'job-001' }, error: null })
        ),
      })),
    } as any);
  });

  it('should upload global video and return success', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'global',
      durationSeconds: '15',
      name: 'My Outro',
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      jobId: 'job-001',
      name: 'My Outro',
      scope: 'global',
    });
    expect(body.data.fileUrl).toContain('gdrive-file-123');
  });

  it('should upload per-book video and return success', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'book',
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      durationSeconds: '10',
      name: 'Book Intro',
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.name).toBe('Book Intro');
    expect(body.data.scope).toBe('book');
  });

  it('should create COMPLETED job with 0 credits for global scope', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'global',
      durationSeconds: '5',
    });

    await POST(request);

    expect(mockAdminClient.from).toHaveBeenCalledWith('sys_jobs_export');
    expect(mockAdminQuery.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        book_id: null,
        export_type: 'user-video',
        status: 'COMPLETED',
        credits_deducted: 0,
        cost_dollars: 0,
      })
    );
  });

  it('should create job with book_id for per-book scope', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'book',
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      durationSeconds: '10',
    });

    await POST(request);

    expect(mockAdminQuery.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        book_id: '123e4567-e89b-12d3-a456-426614174000',
        export_type: 'user-video',
      })
    );
  });

  it('answers 403 + X-GDrive-Reconnect when Google Drive is not connected', async () => {
    const { getValidTokenWithLiveCheck } = await import('@/lib/services/oauth/oauthTokenStorage.service');
    vi.mocked(getValidTokenWithLiveCheck).mockResolvedValueOnce(null);

    const request = createFormDataRequest({
      file: createTestFile(),
      scope: 'global',
      durationSeconds: '10',
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    // Drives the global GDriveReconnectModal via apiFetch, same as the export gate.
    expect(response.headers.get('X-GDrive-Reconnect')).toBe('required');
    const body = await response.json();
    expect(body.error).toContain('reconnect Google');
    expect(mockDriveFilesCreate).not.toHaveBeenCalled();
  });

  it('should reject missing file', async () => {
    const request = createFormDataRequest({
      scope: 'global',
      durationSeconds: '10',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('Missing required field: file');
  });

  it('should reject non-MP4 file', async () => {
    const file = createTestFile('test.avi', 'video/avi');
    const request = createFormDataRequest({
      file,
      scope: 'global',
      durationSeconds: '10',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('Invalid file type');
  });

  it('should reject file over 50MB', async () => {
    const file = createTestFile('test.mp4', 'video/mp4', 51 * 1024 * 1024);
    const request = createFormDataRequest({
      file,
      scope: 'global',
      durationSeconds: '10',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('File too large');
  });

  it('should reject book scope without bookId', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'book',
      durationSeconds: '10',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('bookId is required');
  });

  it('should reject when book not found (per-book scope)', async () => {
    mockAdminQuery.single.mockResolvedValueOnce({
      data: null,
      error: { message: 'not found' },
    });

    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'book',
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      durationSeconds: '10',
    });

    const response = await POST(request);
    expect(response.status).toBe(404);

    const body = await response.json();
    expect(body.error).toContain('Book not found');
  });

  it('should reject missing durationSeconds', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'global',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('durationSeconds');
  });

  it('should reject video longer than 60s', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'global',
      durationSeconds: '90',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('should use ensureLibraryFolderStructure for global scope', async () => {
    const { ensureLibraryFolderStructure } = await import(
      '@/lib/storage/gdrive-folder-manager'
    );

    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'global',
      durationSeconds: '10',
    });

    await POST(request);

    expect(ensureLibraryFolderStructure).toHaveBeenCalledWith(
      'mock-gdrive-token',
      'uploads/videos',
      'user-123'
    );
  });

  it('should use ensureFolderStructure for book scope', async () => {
    const { ensureFolderStructure } = await import(
      '@/lib/storage/gdrive-folder-manager'
    );

    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      scope: 'book',
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      durationSeconds: '10',
    });

    await POST(request);

    expect(ensureFolderStructure).toHaveBeenCalledWith(
      'mock-gdrive-token',
      '123e4567-e89b-12d3-a456-426614174000',
      'uploads/videos',
      'user-123'
    );
  });
});
