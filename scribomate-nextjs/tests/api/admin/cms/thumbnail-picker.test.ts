/**
 * Admin CMS Thumbnail Picker API Tests
 *
 * Covers:
 * - GET /api/admin/cms/books/[bookId]/thumbnails — filters 16:9, 404 on missing book
 * - POST /api/admin/cms/featured-assets/copy-from-thumbnail
 *     happy path, non-16:9 rejection, missing book, GDrive auth failure (403),
 *     oversize (413), unsupported MIME (415), DB rollback.
 *
 * @since Story ch02 channel-cover-picker
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/storage/downloadFromStorageRef', () => ({
  downloadFromStorageRef: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { downloadFromStorageRef } from '@/lib/storage/downloadFromStorageRef';
import { StorageAdapterError } from '@/lib/storage/errors';

// Valid PNG magic-byte header used by the happy-path test — the route now
// sniffs the first bytes of the downloaded buffer and rejects anything
// whose signature does not match JPEG/PNG/WebP.
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
import { GET } from '@/app/api/admin/cms/books/[bookId]/thumbnails/route';
import { POST } from '@/app/api/admin/cms/featured-assets/copy-from-thumbnail/route';
import { buildThumbnailId } from '@/lib/cms/thumbnail-picker.utils';

const GDRIVE_REF = {
  provider: 'google_drive' as const,
  fileId: 'drive-file-1',
  mimeType: 'image/png',
  uploadedAt: '2026-04-01T00:00:00Z',
};

const THUMBNAIL_16_9 = {
  imageUrl: 'https://old-signed.example/thumb1.png',
  storageRef: GDRIVE_REF,
  aspectRatio: '16:9' as const,
  generatedAt: '2026-04-01T00:00:00Z',
  titleText: 'Title',
  subtitleText: 'Subtitle',
  prompt: 'a prompt',
};

const THUMBNAIL_1_1 = {
  imageUrl: 'https://old-signed.example/thumb2.png',
  storageRef: GDRIVE_REF,
  aspectRatio: '1:1' as const,
  generatedAt: '2026-04-01T00:00:00Z',
};

const BOOK_ROW = {
  id: 'book-uuid-1',
  user_id: 'owner-user-1',
  book_data: {
    book: { thumbnails: [THUMBNAIL_16_9, THUMBNAIL_1_1] },
  },
};

const PUBLIC_URL = 'https://example.supabase.co/storage/v1/object/public/featured-book-assets/kids/my-book/cover.png';

function makeBookQuery(row: any, error: any = null) {
  const single = vi.fn().mockResolvedValue({ data: row, error });
  const eq = vi.fn().mockReturnValue({ single });
  const select = vi.fn().mockReturnValue({ eq });
  return { select, eq, single };
}

function makeStorageMock(overrides: any = {}) {
  return {
    list: vi.fn().mockResolvedValue({ data: [], error: null }),
    remove: vi.fn().mockResolvedValue({ data: null, error: null }),
    upload: vi.fn().mockResolvedValue({ error: null }),
    getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: PUBLIC_URL } }),
    ...overrides,
  };
}

describe('GET /api/admin/cms/books/[bookId]/thumbnails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  it('returns only 16:9 thumbnails with stable IDs + previewUrl', async () => {
    const bookQuery = makeBookQuery(BOOK_ROW);
    const client = {
      from: vi.fn().mockReturnValue({ select: bookQuery.select }),
    };
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/admin/cms/books/book-uuid-1/thumbnails');
    const res = await GET(req, { params: Promise.resolve({ bookId: 'book-uuid-1' }) });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data.thumbnails).toHaveLength(1);
    const [thumb] = json.data.thumbnails;
    expect(thumb.aspectRatio).toBe('16:9');
    expect(thumb.id).toBe(buildThumbnailId(THUMBNAIL_16_9, 0));
    expect(thumb.previewUrl).toContain('/api/admin/storage/proxy');
    expect(thumb.previewUrl).toContain(`bookId=${encodeURIComponent('book-uuid-1')}`);
    expect(thumb.isAccessible).toBe(true);
  });

  it('returns 404 when the book does not exist', async () => {
    const bookQuery = makeBookQuery(null, { message: 'not found' });
    const client = {
      from: vi.fn().mockReturnValue({ select: bookQuery.select }),
    };
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/admin/cms/books/missing/thumbnails');
    const res = await GET(req, { params: Promise.resolve({ bookId: 'missing' }) });
    expect(res.status).toBe(404);
  });

  it('returns empty array when book has no thumbnails', async () => {
    const row = { id: 'book-uuid-2', user_id: 'u', book_data: { book: {} } };
    const bookQuery = makeBookQuery(row);
    const client = {
      from: vi.fn().mockReturnValue({ select: bookQuery.select }),
    };
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/admin/cms/books/book-uuid-2/thumbnails');
    const res = await GET(req, { params: Promise.resolve({ bookId: 'book-uuid-2' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.thumbnails).toEqual([]);
  });

  it('rejects non-admin callers', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(
      new Response('forbidden', { status: 403 }) as any,
    );
    const req = new NextRequest('http://localhost/api/admin/cms/books/x/thumbnails');
    const res = await GET(req, { params: Promise.resolve({ bookId: 'x' }) });
    expect(res.status).toBe(403);
  });
});

describe('POST /api/admin/cms/featured-assets/copy-from-thumbnail', () => {
  const VALID_BODY = {
    channelBookId: 'd3b07384-d9a7-4c6d-9f8e-1a2b3c4d5e6f',
    bookId: 'ac4e55a2-1f77-4b3e-8a2f-7d9e0a1b2c3d',
    thumbnailId: buildThumbnailId(THUMBNAIL_16_9, 0),
    channelName: 'kids',
    slug: 'my-book',
  };

  function makeFullClient(opts: { bookRow?: any; dbUpdateError?: any; storage?: any } = {}) {
    const resolvedRow = 'bookRow' in opts ? opts.bookRow : BOOK_ROW;
    const bookQuery = makeBookQuery(resolvedRow);
    const updateEq = vi.fn().mockResolvedValue({ error: opts.dbUpdateError ?? null });
    const update = vi.fn().mockReturnValue({ eq: updateEq });
    const fromMock = vi.fn().mockImplementation((table: string) => {
      if (table === 'cnt_books') return { select: bookQuery.select };
      if (table === 'cms_channel_books') return { update };
      throw new Error(`Unexpected table ${table}`);
    });
    return {
      client: {
        from: fromMock,
        storage: { from: vi.fn().mockReturnValue(opts.storage ?? makeStorageMock()) },
      },
      mocks: { fromMock, update, updateEq },
    };
  }

  function makeRequest(body: any) {
    return new NextRequest('http://localhost/api/admin/cms/featured-assets/copy-from-thumbnail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  it('copies GDrive thumbnail into public bucket and persists public_cover_url', async () => {
    vi.mocked(downloadFromStorageRef).mockResolvedValue({
      buffer: PNG_HEADER,
      mimeType: 'image/png',
      byteLength: PNG_HEADER.length,
    });
    const { client, mocks } = makeFullClient();
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.publicUrl).toBe(PUBLIC_URL);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ public_cover_url: PUBLIC_URL }),
    );
    expect(mocks.updateEq).toHaveBeenCalledWith('id', VALID_BODY.channelBookId);
  });

  it('rejects non-16:9 thumbnails (validation 400)', async () => {
    const { client } = makeFullClient();
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(
      makeRequest({
        ...VALID_BODY,
        thumbnailId: buildThumbnailId(THUMBNAIL_1_1, 1),
      }),
    );
    expect(res.status).toBe(400);
  });

  it('returns 404 for missing book', async () => {
    const { client } = makeFullClient({ bookRow: null });
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(404);
  });

  it('returns 403 when owner Google Drive token is missing', async () => {
    vi.mocked(downloadFromStorageRef).mockRejectedValue(
      new StorageAdapterError('AUTH_REQUIRED', 'no token', 'google_drive'),
    );
    const { client } = makeFullClient();
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(403);
  });

  it('returns 413 when helper raises QUOTA_EXCEEDED (size pre-check)', async () => {
    vi.mocked(downloadFromStorageRef).mockRejectedValue(
      new StorageAdapterError('QUOTA_EXCEEDED', 'too big', 'google_drive'),
    );
    const { client } = makeFullClient();
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(413);
  });

  it('returns 415 when magic-byte sniff rejects the payload (MIME spoof)', async () => {
    vi.mocked(downloadFromStorageRef).mockResolvedValue({
      // Provider claims image/png but the bytes are plainly not a PNG.
      buffer: Buffer.from('%PDF-1.4 ...'),
      mimeType: 'image/png',
      byteLength: 12,
    });
    const { client } = makeFullClient();
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(415);
  });

  it('rolls back the uploaded file when the DB update fails', async () => {
    vi.mocked(downloadFromStorageRef).mockResolvedValue({
      buffer: PNG_HEADER,
      mimeType: 'image/png',
      byteLength: PNG_HEADER.length,
    });
    const storage = makeStorageMock();
    const { client } = makeFullClient({
      storage,
      dbUpdateError: { message: 'boom' },
    });
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(500);

    // The rollback is a remove() call with the uploaded storagePath.
    const removeCalls = storage.remove.mock.calls;
    const lastRemove = removeCalls[removeCalls.length - 1];
    expect(lastRemove?.[0]).toEqual(
      expect.arrayContaining(['kids/my-book/cover.png']),
    );
  });
});
