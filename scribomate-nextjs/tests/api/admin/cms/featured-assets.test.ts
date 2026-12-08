// @vitest-environment node
//
// Node environment: this suite posts multipart bodies, and jsdom's File is
// rejected by Node's built-in undici parser. See images/upload.test.ts.

/**
 * Admin CMS Featured Assets Upload API Tests
 *
 * Covers:
 * - Atomic image upload writes public_cover_url when channelBookId provided
 * - Rollback (storage.remove) when DB update fails
 * - Orphan cleanup removes existing cover.* files before new upload
 * - PDF/audio flow does NOT write to cms_channel_books
 * - DELETE with deleteAllCovers + channelBookId clears the DB column
 *
 * @since Story ch01 channel-cover-foundation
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

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { POST, DELETE } from '@/app/api/admin/cms/featured-assets/route';

const PUBLIC_URL = 'https://example.supabase.co/storage/v1/object/public/featured-book-assets/kids/my-book/cover.png';

interface StorageMock {
  list: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  upload: ReturnType<typeof vi.fn>;
  getPublicUrl: ReturnType<typeof vi.fn>;
}

function makeStorageMock(overrides: Partial<StorageMock> = {}): StorageMock {
  return {
    list: vi.fn().mockResolvedValue({ data: [], error: null }),
    remove: vi.fn().mockResolvedValue({ data: null, error: null }),
    upload: vi.fn().mockResolvedValue({ error: null }),
    getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: PUBLIC_URL } }),
    ...overrides,
  };
}

function makeAdminClient(storage: StorageMock, updateResult: { error: { message: string } | null } = { error: null }) {
  const updateMock = vi.fn().mockReturnThis();
  const eqMock = vi.fn().mockResolvedValue(updateResult);
  const fromMock = vi.fn().mockReturnValue({
    update: updateMock,
    eq: eqMock,
  });
  // chainable: from(...).update(...).eq(...)
  updateMock.mockImplementation(() => ({ eq: eqMock }));

  return {
    from: fromMock,
    storage: {
      from: vi.fn().mockReturnValue(storage),
    },
    _mocks: { fromMock, updateMock, eqMock },
  };
}

function makeRequest(formData: FormData): NextRequest {
  return new NextRequest('http://localhost/api/admin/cms/featured-assets', {
    method: 'POST',
    body: formData,
  });
}

function makePngFile(): File {
  return new File([new Uint8Array([137, 80, 78, 71])], 'cover.png', { type: 'image/png' });
}

function makePdfFile(): File {
  return new File([new Uint8Array([37, 80, 68, 70])], 'book.pdf', { type: 'application/pdf' });
}

describe('POST /api/admin/cms/featured-assets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  it('uploads an image and persists public_cover_url when channelBookId is provided', async () => {
    const storage = makeStorageMock();
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const fd = new FormData();
    fd.append('file', makePngFile());
    fd.append('path', 'kids/my-book/cover.png');
    fd.append('channelBookId', 'cb-uuid-1');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data.publicUrl).toBe(PUBLIC_URL);

    expect(storage.upload).toHaveBeenCalledWith(
      'kids/my-book/cover.png',
      expect.any(Buffer),
      expect.objectContaining({ contentType: 'image/png', upsert: true }),
    );
    expect(client._mocks.fromMock).toHaveBeenCalledWith('cms_channel_books');
    expect(client._mocks.updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ public_cover_url: PUBLIC_URL }),
    );
    expect(client._mocks.eqMock).toHaveBeenCalledWith('id', 'cb-uuid-1');
  });

  it('rolls back the upload if the DB update fails', async () => {
    const storage = makeStorageMock();
    const client = makeAdminClient(storage, { error: { message: 'boom' } });
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const fd = new FormData();
    fd.append('file', makePngFile());
    fd.append('path', 'kids/my-book/cover.png');
    fd.append('channelBookId', 'cb-uuid-1');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(500);

    // Rollback call: a second remove() after the upload with the uploaded path.
    const removeCalls = storage.remove.mock.calls;
    const lastRemove = removeCalls[removeCalls.length - 1];
    expect(lastRemove?.[0]).toContain('kids/my-book/cover.png');
  });

  it('removes orphaned cover.* files before new upload', async () => {
    const storage = makeStorageMock({
      list: vi.fn().mockResolvedValue({
        data: [{ name: 'cover.jpg' }, { name: 'cover.webp' }, { name: 'book.pdf' }],
        error: null,
      }),
    });
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const fd = new FormData();
    fd.append('file', makePngFile());
    fd.append('path', 'kids/my-book/cover.png');
    fd.append('channelBookId', 'cb-uuid-1');

    await POST(makeRequest(fd));

    expect(storage.remove).toHaveBeenCalledWith([
      'kids/my-book/cover.jpg',
      'kids/my-book/cover.webp',
    ]);
  });

  it('does NOT write to cms_channel_books when channelBookId is absent (PDF flow)', async () => {
    const storage = makeStorageMock();
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const fd = new FormData();
    fd.append('file', makePdfFile());
    fd.append('path', 'kids/my-book/book.pdf');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(200);
    expect(client._mocks.fromMock).not.toHaveBeenCalledWith('cms_channel_books');
  });

  it('rejects unauthorized users via requireAdmin', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(
      new Response('forbidden', { status: 403 }) as any,
    );

    const fd = new FormData();
    fd.append('file', makePngFile());
    fd.append('path', 'kids/my-book/cover.png');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(403);
  });

  it('rejects invalid MIME types', async () => {
    const storage = makeStorageMock();
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const bad = new File([new Uint8Array([1, 2])], 'x.bin', { type: 'application/octet-stream' });
    const fd = new FormData();
    fd.append('file', bad);
    fd.append('path', 'kids/my-book/book.pdf');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(400);
  });

  it.each([
    '../other/slug/cover.jpg',
    '/abs/kids/my-book/cover.jpg',
    'kids/../teens/my-book/cover.jpg',
    'kids/my-book/evil.sh',
    'Kids/My-Book/cover.jpg',      // uppercase rejected
    'kids/my-book/book.exe',
    'kids/my book/cover.jpg',      // space
    'kids/my-book/cover.gif',      // disallowed extension
  ])('rejects malformed storage path %s', async (badPath) => {
    const storage = makeStorageMock();
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const fd = new FormData();
    fd.append('file', makePngFile());
    fd.append('path', badPath);
    fd.append('channelBookId', 'cb-uuid-1');

    const res = await POST(makeRequest(fd));
    expect(res.status).toBe(400);
    // Critical: storage must not have been touched for a rejected path.
    expect(storage.upload).not.toHaveBeenCalled();
    expect(storage.list).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/admin/cms/featured-assets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  it('clears public_cover_url when called with deleteAllCovers + channelBookId', async () => {
    const storage = makeStorageMock({
      list: vi.fn().mockResolvedValue({
        data: [{ name: 'cover.jpg' }],
        error: null,
      }),
    });
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/admin/cms/featured-assets', {
      method: 'DELETE',
      body: JSON.stringify({
        path: 'kids/my-book/cover.jpg',
        channelBookId: 'cb-uuid-1',
        deleteAllCovers: true,
      }),
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(storage.remove).toHaveBeenCalledWith(['kids/my-book/cover.jpg']);
    expect(client._mocks.updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ public_cover_url: null }),
    );
    expect(client._mocks.eqMock).toHaveBeenCalledWith('id', 'cb-uuid-1');
  });

  it('single-file delete does not touch cms_channel_books', async () => {
    const storage = makeStorageMock();
    const client = makeAdminClient(storage);
    vi.mocked(getAdminClient).mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/admin/cms/featured-assets', {
      method: 'DELETE',
      body: JSON.stringify({ path: 'kids/my-book/book.pdf' }),
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(storage.remove).toHaveBeenCalledWith(['kids/my-book/book.pdf']);
    expect(client._mocks.fromMock).not.toHaveBeenCalledWith('cms_channel_books');
  });
});
