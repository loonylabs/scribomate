// tests/api/media/video-list.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/media/video/route';

// =============================================================================
// Mocks
// =============================================================================

const mockUser = { id: 'user-123' };

const mockAdminQuery = {
  select: vi.fn(() => mockAdminQuery),
  eq: vi.fn(() => mockAdminQuery),
  not: vi.fn(() => mockAdminQuery),
  is: vi.fn(() => mockAdminQuery),
  or: vi.fn(() => mockAdminQuery),
  order: vi.fn(() => mockAdminQuery),
  then: vi.fn((resolve: (value: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(resolve)
  ),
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

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// =============================================================================
// Test data
// =============================================================================

const globalVideo = {
  id: 'job-001',
  book_id: null,
  file_url: 'http://127.0.0.1:3000/api/storage/proxy?id=file-1&provider=google_drive',
  file_size_bytes: 5000000,
  metadata: {
    storage: {
      provider: 'google_drive',
      id: 'file-1',
      mimeType: 'video/mp4',
      uploadedAt: '2026-02-25T10:00:00.000Z',
    },
    userVideo: {
      name: 'My Outro',
      duration_seconds: 15,
      format: 'mp4',
      scope: 'global',
      original_filename: 'outro.mp4',
    },
  },
  created_at: '2026-02-25T10:00:00.000Z',
};

const bookVideo = {
  id: 'job-002',
  book_id: 'book-456',
  file_url: 'http://127.0.0.1:3000/api/storage/proxy?id=file-2&provider=google_drive',
  file_size_bytes: 3000000,
  metadata: {
    storage: {
      provider: 'google_drive',
      id: 'file-2',
      mimeType: 'video/mp4',
      uploadedAt: '2026-02-25T11:00:00.000Z',
    },
    userVideo: {
      name: 'Book Intro',
      duration_seconds: 8.5,
      format: 'mp4',
      scope: 'book',
      original_filename: 'intro.mp4',
    },
  },
  created_at: '2026-02-25T11:00:00.000Z',
};

// =============================================================================
// Tests
// =============================================================================

describe('GET /api/media/video', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return empty array when no videos exist', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve)
    );

    const request = new NextRequest('http://localhost:3000/api/media/video');
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.videos).toEqual([]);
  });

  it('should return only global videos when no bookId provided', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [globalVideo], error: null }).then(resolve)
    );

    const request = new NextRequest('http://localhost:3000/api/media/video');
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.videos).toHaveLength(1);
    expect(body.data.videos[0]).toMatchObject({
      id: 'job-001',
      name: 'My Outro',
      durationSeconds: 15,
      scope: 'global',
    });
  });

  it('should return global + per-book videos when bookId provided', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [bookVideo, globalVideo], error: null }).then(resolve)
    );

    const request = new NextRequest(
      'http://localhost:3000/api/media/video?bookId=book-456'
    );
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.videos).toHaveLength(2);
    expect(body.data.videos[0].scope).toBe('book');
    expect(body.data.videos[1].scope).toBe('global');
  });

  it('should use is(book_id, null) filter when no bookId', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve)
    );

    const request = new NextRequest('http://localhost:3000/api/media/video');
    await GET(request);

    expect(mockAdminQuery.is).toHaveBeenCalledWith('book_id', null);
  });

  it('should use or() filter when bookId provided', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve)
    );

    const request = new NextRequest(
      'http://localhost:3000/api/media/video?bookId=book-456'
    );
    await GET(request);

    expect(mockAdminQuery.or).toHaveBeenCalledWith(
      'book_id.is.null,book_id.eq.book-456'
    );
  });

  it('should filter by user-video export type', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve)
    );

    const request = new NextRequest('http://localhost:3000/api/media/video');
    await GET(request);

    expect(mockAdminQuery.eq).toHaveBeenCalledWith('export_type', 'user-video');
    expect(mockAdminQuery.eq).toHaveBeenCalledWith('status', 'COMPLETED');
  });

  it('should skip videos with invalid metadata', async () => {
    const invalidMetadataVideo = {
      ...globalVideo,
      id: 'job-bad',
      metadata: { audio: { format: 'mp3' } }, // Not a userVideo metadata
    };

    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({
        data: [globalVideo, invalidMetadataVideo],
        error: null,
      }).then(resolve)
    );

    const request = new NextRequest('http://localhost:3000/api/media/video');
    const response = await GET(request);
    const body = await response.json();

    expect(body.data.videos).toHaveLength(1);
    expect(body.data.videos[0].id).toBe('job-001');
  });

  it('should include mediaRef and createdAt in response (Big-Bang re-egress)', async () => {
    mockAdminQuery.then.mockImplementation((resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [globalVideo], error: null }).then(resolve)
    );

    const request = new NextRequest('http://localhost:3000/api/media/video');
    const response = await GET(request);
    const body = await response.json();

    const video = body.data.videos[0];
    // Post-Big-Bang: routes return a typed `mediaRef`, not a proxy URL.
    expect(video.mediaRef).toEqual(
      expect.objectContaining({ kind: 'gdrive', fileId: 'file-1' }),
    );
    expect(video.fileUrl).toBeUndefined();
    expect(video.createdAt).toBe('2026-02-25T10:00:00.000Z');
    expect(video.fileSizeBytes).toBe(5000000);
  });
});
