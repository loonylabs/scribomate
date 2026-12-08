/**
 * Session Language Enrichment on GET /:sessionId
 *
 * `bookLanguage` is NOT persisted in sess_whiteboard — it must be re-derived
 * from the linked book on every read path. refreshSession() (realtime + post
 * message) hits GET /:sessionId, so if this route drops bookLanguage the
 * in-memory session loses its language and the next AI turn falls back to 'de'
 * (regression guard for "second whiteboard message answers in German").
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
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createClient } from '@/lib/supabase/server';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { GET } from '@/app/api/whiteboard/session/[sessionId]/route';

function createBookLanguageMockClient(userId: string | null, bookLanguage: string | null) {
  const single = vi.fn(() =>
    Promise.resolve({
      data: bookLanguage === null ? { book_data: {} } : { book_data: { book: { language: bookLanguage } } },
      error: null,
    })
  );
  const eq2 = vi.fn(() => ({ single }));
  const eq1 = vi.fn(() => ({ eq: eq2 }));
  const select = vi.fn(() => ({ eq: eq1 }));
  return {
    auth: {
      getUser: vi.fn(() =>
        Promise.resolve({ data: { user: userId ? { id: userId } : null }, error: null })
      ),
    },
    from: vi.fn(() => ({ select })),
  };
}

const ctx = (sessionId: string) => ({ params: Promise.resolve({ sessionId }) });
const req = () => new Request('http://localhost/api/whiteboard/session/s-1', { method: 'GET' });

describe('GET /api/whiteboard/session/:sessionId — language enrichment', () => {
  let mockRepository: MockWhiteboardSessionRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRepository = createMockWhiteboardSessionRepository();
    vi.mocked(createWhiteboardSessionRepository).mockReturnValue(mockRepository as never);
  });

  it('enriches bookLanguage from the linked book (en) even though the row lacks it', async () => {
    vi.mocked(createClient).mockResolvedValue(
      createBookLanguageMockClient('user-1', 'en') as never
    );
    // Repository returns a session with linkedBookId but NO bookLanguage (as in prod).
    mockRepository.loadBySessionId.mockResolvedValue(
      createMockWhiteboardState({ sessionId: 's-1', linkedBookId: 'book-1' })
    );

    const response = await GET(req() as never, ctx('s-1'));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.session.bookLanguage).toBe('en');
  });

  it('leaves bookLanguage unset when the session has no linked book', async () => {
    vi.mocked(createClient).mockResolvedValue(
      createBookLanguageMockClient('user-1', 'en') as never
    );
    mockRepository.loadBySessionId.mockResolvedValue(
      createMockWhiteboardState({ sessionId: 's-1' }) // no linkedBookId
    );

    const response = await GET(req() as never, ctx('s-1'));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.session.bookLanguage).toBeUndefined();
  });
});
