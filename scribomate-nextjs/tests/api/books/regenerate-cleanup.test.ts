/**
 * POST /api/books/[bookId]/regenerate-cleanup
 *
 * Covers: auth guard, ownership pre-check, service delegation, error paths.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetUser, mockBookSingle, mockCleanup } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockBookSingle: vi.fn(),
  mockCleanup: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({ single: mockBookSingle })),
        })),
      })),
    })),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {
    cleanupBookForRegeneration: mockCleanup,
  },
}));

import { POST } from '@/app/api/books/[bookId]/regenerate-cleanup/route';

const BOOK_ID = 'book-1';
const USER_ID = 'user-1';

function makeRequest() {
  return new NextRequest(`http://localhost/api/books/${BOOK_ID}/regenerate-cleanup`, {
    method: 'POST',
  });
}

function ctx() {
  return { params: Promise.resolve({ bookId: BOOK_ID }) };
}

describe('POST /api/books/[bookId]/regenerate-cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await POST(makeRequest(), ctx());

    expect(res.status).toBe(401);
    expect(mockCleanup).not.toHaveBeenCalled();
  });

  it('returns 404 when book does not belong to user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockBookSingle.mockResolvedValue({ data: null, error: { message: 'not found' } });

    const res = await POST(makeRequest(), ctx());

    expect(res.status).toBe(404);
    expect(mockCleanup).not.toHaveBeenCalled();
  });

  it('delegates to cleanupBookForRegeneration and returns the result', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockBookSingle.mockResolvedValue({ data: { id: BOOK_ID }, error: null });
    const fakeResult = {
      success: true,
      deleted: { pivots: 2, orphanEntities: 2, sections: 3, exportJobs: 1 },
      reset: { illustrationCharacters: true, illustrationSections: true },
      errors: [],
    };
    mockCleanup.mockResolvedValue(fakeResult);

    const res = await POST(makeRequest(), ctx());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockCleanup).toHaveBeenCalledWith(BOOK_ID, USER_ID);
    expect(body.data?.result).toEqual(fakeResult);
  });

  it('returns 200 with success:false when cleanup partially fails', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockBookSingle.mockResolvedValue({ data: { id: BOOK_ID }, error: null });
    const fakeResult = {
      success: false,
      deleted: { pivots: 2, orphanEntities: 0, sections: 3, exportJobs: 0 },
      reset: { illustrationCharacters: true, illustrationSections: true },
      errors: ['Failed to delete orphan entities: timeout'],
    };
    mockCleanup.mockResolvedValue(fakeResult);

    const res = await POST(makeRequest(), ctx());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data?.result.success).toBe(false);
    expect(body.data?.result.errors).toHaveLength(1);
  });

  it('returns 500 on unexpected service errors', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockBookSingle.mockResolvedValue({ data: { id: BOOK_ID }, error: null });
    mockCleanup.mockRejectedValue(new Error('Unexpected error'));

    const res = await POST(makeRequest(), ctx());

    expect(res.status).toBe(500);
  });
});
