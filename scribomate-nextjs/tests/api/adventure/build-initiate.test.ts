/**
 * /api/adventure/build/initiate route tests
 *
 * Focus: ownership-403 gate, missing-404, age-gate-422 (owner-only),
 * orchestrator delegation on success.
 *
 * Regression guard for the IDOR fixed in commit a5355a51 — pre-fix this
 * route returned the foreign book's `targetAgeGroup` via the 422 response,
 * creating an enumeration oracle for book existence + age metadata.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { createMockSupabaseClient } from '../../mocks/supabase';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Adventure Mode is admin-only — requireAdmin runs first. Mocked here so the
// ownership / age-gate assertions below exercise an admin caller; one dedicated
// test flips it to verify the 403 gate.
vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const orchestratorHandle = vi.fn();
vi.mock('@/lib/services/jobs/orchestrators/AdventureBuildPipelineOrchestrator', () => ({
  adventureBuildPipelineOrchestrator: {
    handle: (req: unknown) => orchestratorHandle(req),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { POST } from '@/app/api/adventure/build/initiate/route';

const OWNER_ID = 'user-owner';
const FOREIGN_ID = 'user-foreign';
const BOOK_ID = 'book-uuid';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/adventure/build/initiate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

function setupClient(opts: {
  user: { id: string } | null;
  bookRow: { id: string; user_id: string; book_data: unknown } | null;
  bookError?: unknown;
}) {
  const mockClient = createMockSupabaseClient({ user: opts.user });
  mockClient.from = vi.fn().mockImplementation((table: string) => {
    if (table === 'cnt_books') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: opts.bookRow,
              error: opts.bookError ?? null,
            }),
          }),
        }),
      };
    }
    return { select: vi.fn().mockReturnThis() };
  });
  vi.mocked(createClient).mockResolvedValue(mockClient as never);
  return mockClient;
}

describe('POST /api/adventure/build/initiate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orchestratorHandle.mockReset();
    // Default: caller is an admin → gate passes (returns null).
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  it('returns 403 when caller is not admin', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(
      NextResponse.json({ error: 'Admin privileges required' }, { status: 403 }),
    );
    setupClient({ user: { id: OWNER_ID }, bookRow: null });

    const res = await POST(makeRequest({ bookId: BOOK_ID, hookId: 'h1' }));

    expect(res.status).toBe(403);
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 401 when not authenticated', async () => {
    setupClient({ user: null, bookRow: null });

    const res = await POST(makeRequest({ bookId: BOOK_ID, hookId: 'h1' }));

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 403 FORBIDDEN when bookId belongs to another user', async () => {
    setupClient({
      user: { id: FOREIGN_ID },
      bookRow: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: { book: { targetAgeGroup: '2-3', bookType: 'childrens_book' } },
      },
    });

    const res = await POST(makeRequest({ bookId: BOOK_ID, hookId: 'h1' }));

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
    // CRITICAL: 403 response must NOT leak ageGroup of foreign book
    // (the previous 422 oracle leaked '2-3' / '4-6' / '9-11' etc.)
    expect(body).not.toHaveProperty('ageGroup');
    expect(JSON.stringify(body)).not.toContain('2-3');
    expect(JSON.stringify(body)).not.toContain('childrens_book');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 404 NOT_FOUND when bookId does not exist', async () => {
    setupClient({
      user: { id: OWNER_ID },
      bookRow: null,
    });

    const res = await POST(makeRequest({ bookId: BOOK_ID, hookId: 'h1' }));

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('NOT_FOUND');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 422 age-gate for owner with ineligible book (4-6)', async () => {
    setupClient({
      user: { id: OWNER_ID },
      bookRow: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: { book: { targetAgeGroup: '4-6', bookType: 'childrens_book' } },
      },
    });

    const res = await POST(makeRequest({ bookId: BOOK_ID, hookId: 'h1' }));

    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('age-gate');
    // Age-gate for OWN book CAN include ageGroup (caller already knows it)
    expect(body.ageGroup).toBe('4-6');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('delegates to orchestrator for eligible owner book', async () => {
    setupClient({
      user: { id: OWNER_ID },
      bookRow: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: { book: { targetAgeGroup: '9-11', bookType: 'childrens_book' } },
      },
    });
    orchestratorHandle.mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, jobId: 'job-123', status: 'pending' }),
        { status: 200 },
      ),
    );

    const res = await POST(makeRequest({ bookId: BOOK_ID, hookId: 'h1' }));

    expect(orchestratorHandle).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
  });

  it('delegates to orchestrator when bookId missing (orchestrator surfaces validation)', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: OWNER_ID } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    orchestratorHandle.mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: 'missing-bookId' }), {
        status: 400,
      }),
    );

    const res = await POST(makeRequest({ hookId: 'h1' }));

    expect(orchestratorHandle).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(400);
  });
});
