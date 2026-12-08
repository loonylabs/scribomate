/**
 * PUT /api/books/[bookId] — Stale-Snapshot-Guard Tests
 *
 * Verifies the deep-merge behaviour on `book_data` and `book_data.book.*`:
 * fields written server-side via atomic merges (e.g. `book.thumbnailContext`
 * by extract-context, `_agent` by the agent pipeline) must NOT be wiped by
 * a stale-snapshot PUT from `ScribomateBookStorageContext`.
 *
 * Audit (2026-04-26): all 8 `updateData` callers spread `prev`, none rely on
 * the absent-deletes semantics, so DB-fills-gaps is safe.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── Mocks ────────────────────────────────────────────────────────────

const { mockGetUser, mockSelectSingle, mockUpdate, mockUpdateSelectSingle } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockSelectSingle: vi.fn(),
  mockUpdate: vi.fn(),
  mockUpdateSelectSingle: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: vi.fn(() => {
      // First call: SELECT version, book_data → eq → eq → single()
      // Second call: UPDATE(...) → eq → eq → select → single()
      // We distinguish via call order using the mockUpdate fn.
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ single: mockSelectSingle })),
          })),
        })),
        update: vi.fn((updateData: Record<string, unknown>) => {
          mockUpdate(updateData); // capture for assertions
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({ single: mockUpdateSelectSingle })),
              })),
            })),
          };
        }),
      };
    }),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/utils/bookMetadata', () => ({
  extractBookMetadata: vi.fn(() => ({ creationMode: null })),
}));

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {},
}));

import { PUT } from '@/app/api/books/[bookId]/route';

// ── Helpers ───────────────────────────────────────────────────────────

const BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';
const USER_ID = 'user-1';

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest(`http://localhost/api/books/${BOOK_ID}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function ctx() {
  return { params: Promise.resolve({ bookId: BOOK_ID }) };
}

function setupAuth() {
  mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID, email: 'a@b' } }, error: null });
}

function setupSelectResult(currentBook: { version: number; book_data: Record<string, unknown> } | null) {
  mockSelectSingle.mockResolvedValue({ data: currentBook, error: null });
}

function setupUpdateResult(updatedBook: Record<string, unknown> | null = { id: BOOK_ID }) {
  mockUpdateSelectSingle.mockResolvedValue({ data: updatedBook, error: null });
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('PUT /api/books/[bookId] — stale-snapshot guard', () => {
  beforeEach(() => {
    mockGetUser.mockReset();
    mockSelectSingle.mockReset();
    mockUpdate.mockReset();
    mockUpdateSelectSingle.mockReset();
  });

  it('preserves book.thumbnailContext when incoming bookData lacks it', async () => {
    setupAuth();
    setupSelectResult({
      version: 5,
      book_data: {
        book: {
          title: 'My Book',
          thumbnailContext: {
            storyHook: 'persisted hook',
            keyDramaticMoment: 'persisted moment',
            emotionalArc: 'arc',
            mainCharacterCore: 'protagonist',
            extractedAt: '2026-04-26T10:00:00Z',
          },
        },
      },
    });
    setupUpdateResult();

    const response = await PUT(
      makeRequest({
        bookData: {
          book: {
            title: 'My Book',
            // thumbnailContext intentionally missing — stale client snapshot
          },
          ui: {},
          _meta: { version: '3.0', saveTime: 'x', saveCount: 1, currentMode: 'book' },
        },
      }),
      ctx(),
    );

    expect(response.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    const writtenBookData = mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>;
    const writtenBook = writtenBookData.book as Record<string, unknown>;
    expect(writtenBook.thumbnailContext).toEqual({
      storyHook: 'persisted hook',
      keyDramaticMoment: 'persisted moment',
      emotionalArc: 'arc',
      mainCharacterCore: 'protagonist',
      extractedAt: '2026-04-26T10:00:00Z',
    });
  });

  it('preserves book.thumbnails[] when incoming bookData lacks them (new field protection)', async () => {
    setupAuth();
    setupSelectResult({
      version: 7,
      book_data: {
        book: {
          title: 'X',
          thumbnails: [{ imageUrl: 'fid-a', generatedAt: '2026-04-26T11:00:00Z' }],
          activeThumbnailIndex: 0,
        },
      },
    });
    setupUpdateResult();

    await PUT(
      makeRequest({
        bookData: { book: { title: 'X' } },
      }),
      ctx(),
    );

    const writtenBook = (mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>).book as Record<string, unknown>;
    expect(writtenBook.thumbnails).toEqual([{ imageUrl: 'fid-a', generatedAt: '2026-04-26T11:00:00Z' }]);
    expect(writtenBook.activeThumbnailIndex).toBe(0);
  });

  it('preserves top-level _agent and concept when incoming bookData lacks them', async () => {
    setupAuth();
    setupSelectResult({
      version: 3,
      book_data: {
        book: { title: 'A' },
        _agent: { state: 'running', steps: ['init'] },
        concept: { premise: 'a story' },
      },
    });
    setupUpdateResult();

    await PUT(
      makeRequest({
        bookData: { book: { title: 'A' } },
      }),
      ctx(),
    );

    const written = mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>;
    expect(written._agent).toEqual({ state: 'running', steps: ['init'] });
    expect(written.concept).toEqual({ premise: 'a story' });
  });

  it('lets incoming book.* fields win over DB version (incoming wins per key)', async () => {
    setupAuth();
    setupSelectResult({
      version: 1,
      book_data: {
        book: { title: 'old', mood: 'cheerful', thumbnailContext: { storyHook: 'persisted' } },
      },
    });
    setupUpdateResult();

    await PUT(
      makeRequest({
        bookData: { book: { title: 'new', mood: 'dramatic' } },
      }),
      ctx(),
    );

    const writtenBook = (mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>).book as Record<string, unknown>;
    // Incoming wins for keys it carries:
    expect(writtenBook.title).toBe('new');
    expect(writtenBook.mood).toBe('dramatic');
    // But the absent thumbnailContext is preserved from DB:
    expect(writtenBook.thumbnailContext).toEqual({ storyHook: 'persisted' });
  });

  it('hard-pins illustration to the DB version regardless of incoming', async () => {
    setupAuth();
    setupSelectResult({
      version: 2,
      book_data: {
        book: { title: 'Y' },
        illustration: { sections: { 'sec-1': { moments: [] } }, version: 'db' },
      },
    });
    setupUpdateResult();

    await PUT(
      makeRequest({
        bookData: {
          book: { title: 'Y' },
          // Stale client tries to overwrite illustration — must be ignored.
          illustration: { sections: {}, version: 'stale-client' },
        },
      }),
      ctx(),
    );

    const writtenIllustration = (mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>).illustration as Record<string, unknown>;
    expect(writtenIllustration.version).toBe('db');
  });

  it('drops illustration from merged result when DB has none (no incoming illustration leak)', async () => {
    setupAuth();
    setupSelectResult({
      version: 1,
      book_data: {
        book: { title: 'Z' },
        // No illustration in DB.
      },
    });
    setupUpdateResult();

    await PUT(
      makeRequest({
        bookData: {
          book: { title: 'Z' },
          illustration: { sneaky: 'leak' },
        },
      }),
      ctx(),
    );

    const written = mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>;
    expect('illustration' in written).toBe(false);
  });

  it('handles bookData with no book sub-object (top-level-only payload)', async () => {
    setupAuth();
    setupSelectResult({
      version: 1,
      book_data: {
        book: { title: 'Persist', thumbnailContext: { storyHook: 'kept' } },
        ui: { someUiKey: 'kept' },
      },
    });
    setupUpdateResult();

    await PUT(
      makeRequest({
        bookData: { ui: { someUiKey: 'updated' } },
      }),
      ctx(),
    );

    const written = mockUpdate.mock.calls[0][0].book_data as Record<string, unknown>;
    // ui changes from incoming
    expect(written.ui).toEqual({ someUiKey: 'updated' });
    // book is preserved entirely from DB (no incoming.book → top-level merge keeps DB book)
    expect(written.book).toEqual({ title: 'Persist', thumbnailContext: { storyHook: 'kept' } });
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const response = await PUT(
      makeRequest({ bookData: { book: { title: 'x' } } }),
      ctx(),
    );

    expect(response.status).toBe(401);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
