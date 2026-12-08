/**
 * PATCH /api/books/[bookId]/sections/rename-title
 *
 * Covered: auth guard, Zod validation (whitespace-only title), ownership check,
 * successful rename, non-whiteboard book (no book_data update).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── Mocks (hoisted so vi.mock factories can reference them) ──────────────────

const { mockGetUser, mockBookSingle, mockSectionUpdate, mockBookDataUpdate } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockBookSingle: vi.fn(),
  mockSectionUpdate: vi.fn(),
  mockBookDataUpdate: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: vi.fn((table: string) => {
      if (table === 'cnt_books') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({ single: mockBookSingle })),
            })),
          })),
          update: vi.fn((data: unknown) => {
            mockBookDataUpdate(data);
            return {
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ data: null, error: null })),
              })),
            };
          }),
        };
      }
      if (table === 'cnt_book_sections') {
        return {
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => mockSectionUpdate()),
            })),
          })),
        };
      }
      return {};
    }),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));

import { PATCH } from '@/app/api/books/[bookId]/sections/rename-title/route';

// ── Helpers ──────────────────────────────────────────────────────────────────

const BOOK_ID = 'book-abc';
const USER_ID = 'user-abc';

function makeRequest(body: unknown) {
  return new NextRequest(
    `http://localhost/api/books/${BOOK_ID}/sections/rename-title`,
    { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } },
  );
}

function ctx() {
  return { params: Promise.resolve({ bookId: BOOK_ID }) };
}

function authUser() {
  mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } } });
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('PATCH /api/books/[bookId]/sections/rename-title', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSectionUpdate.mockResolvedValue({ data: null, error: null });
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await PATCH(makeRequest({ sectionIndex: 0, newTitle: 'X' }), ctx());
    expect(res.status).toBe(401);
  });

  it('returns 400 for whitespace-only title', async () => {
    authUser();
    mockBookSingle.mockResolvedValue({ data: { id: BOOK_ID, book_data: {} }, error: null });
    const res = await PATCH(makeRequest({ sectionIndex: 0, newTitle: '   ' }), ctx());
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing fields', async () => {
    authUser();
    const res = await PATCH(makeRequest({ newTitle: 'No index' }), ctx());
    expect(res.status).toBe(400);
  });

  it('returns 404 when book not found', async () => {
    authUser();
    mockBookSingle.mockResolvedValue({ data: null, error: { message: 'not found' } });
    const res = await PATCH(makeRequest({ sectionIndex: 0, newTitle: 'Title' }), ctx());
    expect(res.status).toBe(404);
  });

  it('renames section and returns success for non-whiteboard book', async () => {
    authUser();
    mockBookSingle.mockResolvedValue({ data: { id: BOOK_ID, book_data: { book: {} } }, error: null });

    const res = await PATCH(makeRequest({ sectionIndex: 1, newTitle: 'New Name' }), ctx());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    // No whiteboard concept → book_data should NOT be updated
    expect(mockBookDataUpdate).not.toHaveBeenCalled();
  });

  it('also updates book_data for whiteboard books', async () => {
    authUser();
    mockBookSingle.mockResolvedValue({
      data: {
        id: BOOK_ID,
        book_data: {
          book: {
            whiteboardStoryConfig: {
              concept: {
                sections: [
                  { index: 0, title: 'Old' },
                  { index: 1, title: 'Second' },
                ],
              },
            },
          },
        },
      },
      error: null,
    });

    const res = await PATCH(makeRequest({ sectionIndex: 0, newTitle: 'Renamed' }), ctx());

    expect(res.status).toBe(200);
    expect(mockBookDataUpdate).toHaveBeenCalledOnce();
    const updatedData = mockBookDataUpdate.mock.calls[0][0] as { book_data: { book: { whiteboardStoryConfig: { concept: { sections: { title: string }[] } } } } };
    expect(updatedData.book_data.book.whiteboardStoryConfig.concept.sections[0].title).toBe('Renamed');
    expect(updatedData.book_data.book.whiteboardStoryConfig.concept.sections[1].title).toBe('Second');
  });
});
