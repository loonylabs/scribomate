// tests/api/images/history-batch.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/images/history-batch/route';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

const mockUser = { id: 'user-123' };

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
    Promise.resolve({ user: mockUser, supabase: {} })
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

describe('GET /api/images/history-batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('groups supabase moment images by momentId with signed URLs', async () => {
    const metadata: ExportJobMetadata = {
      image: {
        moment_id: 'moment-1',
        prompt: 'test prompt',
        storage_path: 'user-123/book-456/sections/sec-1/123.png',
      },
      storage: {
        provider: 'supabase',
        id: 'exp-book-images/user-123/book-456/sections/sec-1/123.png',
      },
    } as ExportJobMetadata;

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:00:00Z',
          section_id: 'sec-1',
          metadata,
        },
      ],
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history-batch?bookId=11111111-1111-4111-8111-111111111111'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.moments['moment-1']).toHaveLength(1);
    expect(body.moments['moment-1'][0].signedUrl).toBe('https://example.com/signed-url');
    expect(body.moments['moment-1'][0].storagePath).toBe(
      'user-123/book-456/sections/sec-1/123.png'
    );
  });

  it('skips jobs without moment_id in default (assigned) mode', async () => {
    const metadata: ExportJobMetadata = {
      image: {
        prompt: 'no moment',
        storage_path: 'user-123/book-456/sections/sec-1/unassigned.png',
      },
      storage: {
        provider: 'supabase',
        id: 'exp-book-images/user-123/book-456/sections/sec-1/unassigned.png',
      },
    } as ExportJobMetadata;

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:00:00Z',
          section_id: 'sec-1',
          metadata,
        },
      ],
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history-batch?bookId=11111111-1111-4111-8111-111111111111'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(Object.keys(body.moments)).toHaveLength(0);
  });

  it('groups unassigned images by storagePath when unassigned=true', async () => {
    const metadata: ExportJobMetadata = {
      image: {
        prompt: 'unassigned',
        storage_path: 'user-123/book-456/sections/sec-1/free.png',
      },
      storage: {
        provider: 'supabase',
        id: 'exp-book-images/user-123/book-456/sections/sec-1/free.png',
      },
    } as ExportJobMetadata;

    mockAdminQuery.order.mockResolvedValueOnce({
      data: [
        {
          id: 'job-1',
          file_url: null,
          created_at: '2026-02-06T19:00:00Z',
          section_id: 'sec-1',
          metadata,
        },
      ],
      error: null,
    });

    const request = new NextRequest(
      'http://localhost/api/images/history-batch?bookId=11111111-1111-4111-8111-111111111111&unassigned=true'
    );

    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    const groups = Object.values(body.moments) as unknown[][];
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(1);
  });

  it('rejects invalid bookId', async () => {
    const request = new NextRequest(
      'http://localhost/api/images/history-batch?bookId=not-a-uuid'
    );

    const response = await GET(request);
    expect(response.status).toBe(400);
  });
});
