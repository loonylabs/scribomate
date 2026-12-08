/**
 * Session Language Resolution Tests
 * POST /api/whiteboard/session
 *
 * The linked book's `book_data.book.language` is the single source of truth
 * for the whiteboard session language. A client-provided `bookLanguage` must
 * NOT override the book's language when a bookId is present (regression guard
 * for the "AI answers in German on an English book" bug).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createMockWhiteboardSessionRepository,
  createMockWhiteboardState,
  type MockWhiteboardSessionRepository,
} from '../../mocks/whiteboard-repository';

vi.mock('@/repositories/whiteboard-session.repository', () => ({
  createWhiteboardSessionRepository: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { POST } from '@/app/api/whiteboard/session/route';

/**
 * Mock Supabase client that authenticates + serves a cnt_books row with the
 * given language via the `.from().select().eq().eq().single()` chain.
 */
function createBookLanguageMockClient(
  userId: string | null,
  bookLanguage: string | null
) {
  const single = vi.fn(() =>
    Promise.resolve({
      data: bookLanguage === null
        ? { book_data: {} }
        : { book_data: { book: { language: bookLanguage } } },
      error: null,
    })
  );
  const eq2 = vi.fn(() => ({ single }));
  const eq1 = vi.fn(() => ({ eq: eq2 }));
  const select = vi.fn(() => ({ eq: eq1 }));

  return {
    auth: {
      getUser: vi.fn(() =>
        Promise.resolve({
          data: { user: userId ? { id: userId } : null },
          error: null,
        })
      ),
    },
    from: vi.fn(() => ({ select })),
  };
}

const createRequest = (body: Record<string, unknown>) =>
  new Request('http://localhost/api/whiteboard/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/whiteboard/session — language resolution', () => {
  let mockRepository: MockWhiteboardSessionRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRepository = createMockWhiteboardSessionRepository();
    vi.mocked(createWhiteboardSessionRepository).mockReturnValue(mockRepository as never);
  });

  it('book language (en) wins over a stale client-provided bookLanguage (de) — new session', async () => {
    // Book is English, but the client (e.g. non-hydrated UI locale) sends 'de'.
    vi.mocked(createClient).mockResolvedValue(
      createBookLanguageMockClient('user-1', 'en') as never
    );
    mockRepository.loadByBookId.mockResolvedValue(null); // no existing session
    mockRepository.saveSession.mockResolvedValue('db-id-1');

    const response = await POST(
      createRequest({ bookId: 'book-1', bookLanguage: 'de' }) as never
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.session.bookLanguage).toBe('en');
  });

  it('book language (en) wins over stale client bookLanguage (de) — existing session by bookId', async () => {
    vi.mocked(createClient).mockResolvedValue(
      createBookLanguageMockClient('user-1', 'en') as never
    );
    mockRepository.loadByBookId.mockResolvedValue(
      createMockWhiteboardState({ sessionId: 'existing-1' })
    );

    const response = await POST(
      createRequest({ bookId: 'book-1', bookLanguage: 'de' }) as never
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.created).toBe(false);
    expect(data.session.bookLanguage).toBe('en');
  });

  it('falls back to client bookLanguage when the book has no language set', async () => {
    vi.mocked(createClient).mockResolvedValue(
      createBookLanguageMockClient('user-1', null) as never
    );
    mockRepository.loadByBookId.mockResolvedValue(null);
    mockRepository.saveSession.mockResolvedValue('db-id-2');

    const response = await POST(
      createRequest({ bookId: 'book-1', bookLanguage: 'en' }) as never
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.session.bookLanguage).toBe('en');
  });

  it('uses client bookLanguage when no bookId is provided (unlinked session)', async () => {
    vi.mocked(createClient).mockResolvedValue(
      createBookLanguageMockClient('user-1', 'en') as never
    );
    mockRepository.loadBySessionId.mockResolvedValue(null);
    mockRepository.saveSession.mockResolvedValue('db-id-3');

    const response = await POST(
      createRequest({ bookLanguage: 'en' }) as never
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.session.bookLanguage).toBe('en');
  });
});
