// @vitest-environment node
// tests/api/images/character-upload.test.ts
//
// Node environment: this suite posts multipart bodies, and jsdom's File is
// rejected by Node's built-in undici parser. See upload.test.ts for the detail.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/images/character-upload/route';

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
  // Big-Bang (re-egress): the upload factory now persists the bare GDrive
  // `fileId` as `imageUrl` (no Railway-proxy URL leaks anywhere). Mock a
  // GDrive storage ref so the assertion below sees a stable fileId value.
  provider: 'google_drive' as const,
  fileId: 'gdrive-file-character-001',
  mimeType: 'image/png',
  uploadedAt: '2026-02-20T00:00:00.000Z',
};

vi.mock('@/lib/storage', () => {
  return {
    getStorageProvider: vi.fn(() => ({
      uploadFile: vi.fn(async () => mockStorageRef),
      getDownloadUrl: vi.fn(async () => 'https://drive.google.com/uc?id=gdrive-file-character-001&export=download'),
    })),
  };
});

const mockUpdateCharacterImage = vi.fn();
vi.mock('@/repositories/book-data.repository', () => ({
  createBookDataRepository: vi.fn(() => ({
    updateCharacterImage: mockUpdateCharacterImage,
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

  return new NextRequest('http://localhost:3000/api/images/character-upload', {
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

describe('POST /api/images/character-upload', () => {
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

  it('should upload character image and return success', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      characterId: 'char-001',
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      jobId: 'job-001',
      imageUrl: 'gdrive-file-character-001',
    });
    expect(body.data.storagePath).toContain('char-001');
    expect(body.data.generatedAt).toBeDefined();
  });

  it('should call BookDataRepository.updateCharacterImage', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      characterId: 'char-001',
    });

    await POST(request);

    expect(mockUpdateCharacterImage).toHaveBeenCalledWith(
      'book-456',
      'char-001',
      expect.objectContaining({
        imageUrl: 'gdrive-file-character-001',
        prompt: 'User upload',
      })
    );
  });

  it('should create sys_jobs_export with character-image export type', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      characterId: 'char-001',
    });

    await POST(request);

    expect(mockAdminClient.from).toHaveBeenCalledWith('sys_jobs_export');
    expect(mockAdminQuery.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        book_id: 'book-456',
        export_type: 'character-image',
        status: 'COMPLETED',
        credits_deducted: 0,
      })
    );
  });

  it('should reject missing characterId', async () => {
    const file = createTestFile();
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
    });

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain('Missing required fields');
    expect(body.error).toContain('characterId');
  });

  it('should reject invalid file type', async () => {
    const file = createTestFile('test.gif', 'image/gif');
    const request = createFormDataRequest({
      file,
      bookId: 'book-456',
      characterId: 'char-001',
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
      characterId: 'char-001',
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
      characterId: 'char-001',
    });

    const response = await POST(request);
    expect(response.status).toBe(404);

    const body = await response.json();
    expect(body.error).toContain('Book not found');
  });
});
