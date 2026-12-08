// @vitest-environment node
// tests/api/images/upload.test.ts
//
// Node environment, pinned so it never runs under jsdom: this suite posts multipart bodies.
// jsdom supplies its own File/Blob, and Node's built-in undici rejects them —
// `multipartFormDataParser` brand-checks via `webidl.is.File(value)` rather than
// duck-typing, so a jsdom File fails the assert and `request.formData()` throws.
// The route catches that and answers 500 through handleAPIError, which is why
// every expectation here failed, including the ones asserting 400.
// Nothing in these tests needs a DOM.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/images/upload/route';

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

const mockStorageRef = {
  // Big-Bang (re-egress): the upload factory persists the bare GDrive
  // `fileId` as `imageUrl` (no Railway-proxy URL leaks anywhere).
  provider: 'google_drive' as const,
  fileId: 'gdrive-file-moment-789',
  mimeType: 'image/png',
  uploadedAt: '2026-02-20T00:00:00.000Z',
};

vi.mock('@/lib/storage', () => {
  return {
    getStorageProvider: vi.fn(() => ({
      uploadFile: vi.fn(async () => mockStorageRef),
      getDownloadUrl: vi.fn(async () => 'https://drive.google.com/uc?id=gdrive-file-moment-789&export=download'),
    })),
  };
});

const mockUpdateMomentImage = vi.fn();
vi.mock('@/repositories/book-data.repository', () => ({
  createBookDataRepository: vi.fn(() => ({
    updateMomentImage: mockUpdateMomentImage,
  })),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidTokenWithLiveCheck: vi.fn(async () => 'mock-gdrive-token'),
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
    formData.append(key, value);
  }

  return new NextRequest('http://localhost:3000/api/images/upload', {
    method: 'POST',
    body: formData,
  });
}

function createTestFile(
  name = 'test.png',
  type = 'image/png',
  sizeBytes = 1024
): File {
  const buffer = new ArrayBuffer(sizeBytes);
  return new File([buffer], name, { type });
}

// =============================================================================
// Tests
// =============================================================================

describe('POST /api/images/upload', () => {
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

  it('should upload image and return success', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      jobId: 'job-001',
      imageUrl: 'gdrive-file-moment-789',
    });
    expect(body.data.storagePath).toContain('moment-789');
    expect(body.data.generatedAt).toBeDefined();
  });

  it('should call BookDataRepository.updateMomentImage', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    await POST(request);

    expect(mockUpdateMomentImage).toHaveBeenCalledWith(
      'book-456',
      'section-001',
      'moment-789',
      expect.objectContaining({
        imageUrl: 'gdrive-file-moment-789',
        prompt: 'User upload',
      })
    );
  });

  it('should create sys_jobs_export record with COMPLETED status', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    await POST(request);

    expect(mockAdminClient.from).toHaveBeenCalledWith('sys_jobs_export');
    expect(mockAdminQuery.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        book_id: 'book-456',
        export_type: 'section-image',
        status: 'COMPLETED',
        credits_deducted: 0,
        cost_dollars: 0,
      })
    );
  });

  it('should reject missing required fields', async () => {
    // Missing file
    const request = createFormDataRequest({
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('Missing required fields');
  });

  it('should reject invalid file type', async () => {
    const file = createTestFile('test.gif', 'image/gif');
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('Invalid file type');
  });

  it('should reject file exceeding 10MB', async () => {
    const file = createTestFile('test.png', 'image/png', 11 * 1024 * 1024);
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('File too large');
  });

  it('should reject when book not found', async () => {
    mockAdminQuery.single.mockResolvedValueOnce({
      data: null,
      error: { message: 'not found' },
    });

    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-999',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    expect(response.status).toBe(404);

    const body = await response.json();
    expect(body.error).toContain('Book not found');
  });

  it('answers 403 + X-GDrive-Reconnect when Google Drive is not connected', async () => {
    const { getValidTokenWithLiveCheck } = await import('@/lib/services/oauth/oauthTokenStorage.service');
    vi.mocked(getValidTokenWithLiveCheck).mockResolvedValueOnce(null);

    const request = createFormDataRequest({
      file: createTestFile(),
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    // Drives the global GDriveReconnectModal via apiFetch, same as the export gate.
    expect(response.headers.get('X-GDrive-Reconnect')).toBe('required');
    const body = await response.json();
    expect(body.error).toContain('reconnect Google');
    expect(mockAdminQuery.insert).not.toHaveBeenCalled();
  });

  it('should accept JPEG files', async () => {
    const file = createTestFile('photo.jpg', 'image/jpeg');
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
  });

  it('should accept WebP files', async () => {
    const file = createTestFile('image.webp', 'image/webp');
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      sectionId: 'section-001',
      momentId: 'moment-789',
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
  });
});
