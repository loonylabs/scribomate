// tests/api/images/history.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/images/history/route';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

const mockUser = { id: 'user-123' };

const mockSupabaseQuery = {
  select: vi.fn(() => mockSupabaseQuery),
  eq: vi.fn(() => mockSupabaseQuery),
  single: vi.fn(),
};

const mockSupabaseClient = {
  from: vi.fn(() => mockSupabaseQuery),
};

const mockAdminQuery = {
  select: vi.fn(() => mockAdminQuery),
  eq: vi.fn(() => mockAdminQuery),
  in: vi.fn(() => mockAdminQuery),
  order: vi.fn(),
};

const mockAdminClient = {
  from: vi.fn(() => mockAdminQuery),
};

vi.mock('@/lib/api', () => ({
  requireAuthWithClient: vi.fn(() =>
    Promise.resolve({
      user: mockUser,
      supabase: mockSupabaseClient,
    })
  ),
  errors: {
    validation: vi.fn((message: string) => new Response(message, { status: 400 })),
  },
  handleAPIError: vi.fn((error: unknown) => new Response(String(error), { status: 500 })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => mockAdminClient),
}));

vi.mock('@/lib/storage', () => {
  const buildUrl = async (ref: any) => {
    if (ref.provider === 'google_drive') {
      return `/api/storage/proxy?id=${ref.fileId}&provider=google_drive`;
    }
    return 'https://example.com/signed-url';
  };
  return {
    getStorageProvider: vi.fn(() => ({
      getStreamUrl: vi.fn(buildUrl),
      getViewUrl: vi.fn(buildUrl),
      getDownloadUrl: vi.fn(buildUrl),
    })),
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

describe('GET /api/images/history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return Google Drive images via proxy URL (no token needed)', async () => {
    const metadata: ExportJobMetadata = {
      image: {
        character_id: 'char-1',
        prompt: 'test prompt',
        storage_path: 'user-123/book-456/characters/char-1/123.png',
      },
      storage: {
        provider: 'google_drive',
        id: 'gdrive-file-1',
      },
    } as ExportJobMetadata;

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:02:52Z',
          metadata,
        },
      ],
      error: null,
    });

    mockSupabaseQuery.single.mockResolvedValueOnce({
      data: {
        book_data: {
          illustration: {
            characters: [{ id: 'char-1', image: { storagePath: 'user-123/book-456/characters/char-1/123.png' } }],
          },
        },
      },
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history?bookId=11111111-1111-4111-8111-111111111111&entityType=character&entityId=char-1'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.images).toHaveLength(1);
    // Big-Bang (re-egress): signedUrl is now the bare GDrive fileId.
    // `<GDriveImage src={signedUrl}>` resolves it to a blob URL.
    expect(body.images[0].signedUrl).toBe('gdrive-file-1');
    expect(body.images[0].isCurrent).toBe(true);
  });

  it('should mark correct isCurrent for Google Drive using metadata.image.storage_path', async () => {
    const currentMetadata: ExportJobMetadata = {
      image: {
        character_id: 'char-1',
        prompt: 'prompt 2',
        storage_path: 'user-123/book-456/characters/char-1/456.png',
      },
      storage: {
        provider: 'google_drive',
        id: 'gdrive-file-2',
      },
    } as ExportJobMetadata;

    const oldMetadata: ExportJobMetadata = {
      image: {
        character_id: 'char-1',
        prompt: 'prompt 1',
        storage_path: 'user-123/book-456/characters/char-1/123.png',
      },
      storage: {
        provider: 'google_drive',
        id: 'gdrive-file-1',
      },
    } as ExportJobMetadata;

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-2',
          file_url: null,
          created_at: '2026-02-06T20:00:00Z',
          metadata: currentMetadata,
        },
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:00:00Z',
          metadata: oldMetadata,
        },
      ],
      error: null,
    });

    mockSupabaseQuery.single.mockResolvedValueOnce({
      data: {
        book_data: {
          illustration: {
            characters: [{ id: 'char-1', image: { storagePath: 'user-123/book-456/characters/char-1/456.png' } }],
          },
        },
      },
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history?bookId=11111111-1111-4111-8111-111111111111&entityType=character&entityId=char-1'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.images).toHaveLength(2);

    // Newer image (456.png) should be marked as current
    const currentImage = body.images.find((img: any) => img.id === 'job-2');
    const oldImage = body.images.find((img: any) => img.id === 'job-1');
    expect(currentImage.isCurrent).toBe(true);
    expect(oldImage.isCurrent).toBe(false);
  });

  it('should return Supabase images with signed URLs', async () => {
    const metadata: ExportJobMetadata = {
      image: {
        character_id: 'char-1',
        prompt: 'test prompt',
        storage_path: 'user-123/book-456/characters/char-1/123.png',
      },
      storage: {
        provider: 'supabase',
        id: 'exp-book-images/user-123/book-456/characters/char-1/123.png',
      },
    } as ExportJobMetadata;

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:02:52Z',
          metadata,
        },
      ],
      error: null,
    });

    mockSupabaseQuery.single.mockResolvedValueOnce({
      data: {
        book_data: {
          illustration: {
            characters: [{ id: 'char-1', image: { storagePath: 'user-123/book-456/characters/char-1/123.png' } }],
          },
        },
      },
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history?bookId=11111111-1111-4111-8111-111111111111&entityType=character&entityId=char-1'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.images).toHaveLength(1);
    expect(body.images[0].signedUrl).toBe('https://example.com/signed-url');
    expect(body.images[0].isCurrent).toBe(true);
  });

  it('should filter out images without valid download URLs', async () => {
    // Job with no storage metadata → signedUrl will be empty → filtered out
    const metadataNoStorage = {
      image: {
        character_id: 'char-1',
        prompt: 'test prompt',
      },
    };

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:02:52Z',
          metadata: metadataNoStorage,
        },
      ],
      error: null,
    });

    mockSupabaseQuery.single.mockResolvedValueOnce({
      data: { book_data: { illustration: { characters: [] } } },
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history?bookId=11111111-1111-4111-8111-111111111111&entityType=character&entityId=char-1'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.images).toHaveLength(0);
  });
});
