/**
 * GET /api/books/[bookId]/regenerate-preview
 *
 * Covers: auth guard, service delegation, 404 on access denied.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetUser, mockCheck } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockCheck: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {
    checkBookRegenerationDependencies: mockCheck,
  },
}));

import { GET } from '@/app/api/books/[bookId]/regenerate-preview/route';

const BOOK_ID = 'book-1';
const USER_ID = 'user-1';

function makeRequest() {
  return new NextRequest(`http://localhost/api/books/${BOOK_ID}/regenerate-preview`);
}

function ctx() {
  return { params: Promise.resolve({ bookId: BOOK_ID }) };
}

describe('GET /api/books/[bookId]/regenerate-preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await GET(makeRequest(), ctx());

    expect(res.status).toBe(401);
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it('delegates to EntityCascadeService.checkBookRegenerationDependencies and returns the check', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    const fakeCheck = {
      bookId: BOOK_ID,
      canCleanup: true,
      entities: [],
      blockedBy: [],
      willDelete: { bookEntityPivots: 0, orphanEntities: 0, bookSections: 0, ttiImagesEstimate: 0 },
      willReset: { illustrationCharacters: 0, illustrationSections: 0 },
    };
    mockCheck.mockResolvedValue(fakeCheck);

    const res = await GET(makeRequest(), ctx());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockCheck).toHaveBeenCalledWith(BOOK_ID, USER_ID);
    expect(body.data?.check).toEqual(fakeCheck);
  });

  it('returns 404 when service throws "access denied"', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockCheck.mockRejectedValue(new Error('Book not found or access denied'));

    const res = await GET(makeRequest(), ctx());

    expect(res.status).toBe(404);
  });

  it('returns 500 on unexpected errors', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
    mockCheck.mockRejectedValue(new Error('Unexpected DB error'));

    const res = await GET(makeRequest(), ctx());

    expect(res.status).toBe(500);
  });
});
