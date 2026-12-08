/**
 * /api/adventure/prep/initiate route tests
 *
 * Focus: ownership-403 gate, missing-404, age-gate-422 (owner-only),
 * cache-hit-200, and orchestrator delegation.
 *
 * Regression guard for the IDOR fixed in commit a5355a51 — pre-fix this
 * route returned foreign books' full `book_data.adventures` payload to
 * any authenticated caller on cache-hit.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { createMockSupabaseClient } from '../../mocks/supabase';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Adventure Mode is admin-only — requireAdmin runs first. Mocked here so the
// ownership / age-gate / cache assertions below exercise an admin caller; one
// dedicated test flips it to verify the 403 gate.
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

// The orchestrator's handle() is mocked — these tests verify the gate
// behavior, not the pipeline body.
const orchestratorHandle = vi.fn();
vi.mock('@/lib/services/jobs/orchestrators/AdventurePrepPipelineOrchestrator', () => ({
  adventurePrepPipelineOrchestrator: {
    handle: (req: unknown) => orchestratorHandle(req),
  },
}));

// Service-role client (used inside isCacheValid only — post-ownership-verified).
const serviceFrom = vi.fn();
vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: () => ({ from: serviceFrom }),
}));

// Stable hash for deterministic cache-hit test
vi.mock('@/lib/services/adventure/sectionHash', () => ({
  resolveSectionContent: (row: { selected_draft?: { content?: string | null } }) =>
    row.selected_draft?.content ?? null,
  hashSectionContent: () => 'abc123',
}));

import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { POST } from '@/app/api/adventure/prep/initiate/route';

const OWNER_ID = 'user-owner';
const FOREIGN_ID = 'user-foreign';
const BOOK_ID = 'book-uuid';

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/adventure/prep/initiate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

function setupClient(opts: {
  user: { id: string } | null;
  bookRow: { id: string; user_id: string; book_data: unknown } | null;
  bookError?: unknown;
}) {
  const mockClient = createMockSupabaseClient({
    user: opts.user,
  });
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

describe('POST /api/adventure/prep/initiate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orchestratorHandle.mockReset();
    serviceFrom.mockReset();
    // Default: caller is an admin → gate passes (returns null).
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  it('returns 403 when caller is not admin', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(
      NextResponse.json({ error: 'Admin privileges required' }, { status: 403 }),
    );
    setupClient({ user: { id: OWNER_ID }, bookRow: null });

    const res = await POST(makeRequest({ bookId: BOOK_ID }));

    expect(res.status).toBe(403);
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 401 when not authenticated', async () => {
    setupClient({ user: null, bookRow: null });

    const res = await POST(makeRequest({ bookId: BOOK_ID }));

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
        book_data: { book: { targetAgeGroup: '9-11', bookType: 'childrens_book' } },
      },
    });

    const res = await POST(makeRequest({ bookId: BOOK_ID }));

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
    // CRITICAL: 403 response must NOT leak ageGroup of foreign book
    expect(body).not.toHaveProperty('ageGroup');
    expect(JSON.stringify(body)).not.toContain('9-11');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 404 NOT_FOUND when bookId does not exist', async () => {
    setupClient({
      user: { id: OWNER_ID },
      bookRow: null,
    });

    const res = await POST(makeRequest({ bookId: BOOK_ID }));

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('NOT_FOUND');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 422 age-gate for owner with ineligible book (2-3)', async () => {
    setupClient({
      user: { id: OWNER_ID },
      bookRow: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: { book: { targetAgeGroup: '2-3', bookType: 'childrens_book' } },
      },
    });

    const res = await POST(makeRequest({ bookId: BOOK_ID }));

    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('age-gate');
    // Age-gate response for OWN book may include ageGroup (no leak risk)
    expect(body.ageGroup).toBe('2-3');
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('returns 200 cache-hit when adventures match section hashes', async () => {
    setupClient({
      user: { id: OWNER_ID },
      bookRow: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: {
          book: { targetAgeGroup: '9-11', bookType: 'childrens_book' },
          adventures: {
            extractedAt: '2026-05-10T00:00:00Z',
            hooks: [{ id: 'h1' }],
            sectionContexts: [{ id: 'sec1', sectionHash: 'abc123' }],
          },
        },
      },
    });

    // Service-role section query returns matching hash → cache valid
    serviceFrom.mockImplementation((table: string) => {
      if (table === 'cnt_book_sections') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'sec1',
                  selected_draft: { content: 'consistent content' },
                  drafts: null,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      return { select: vi.fn().mockReturnThis() };
    });

    // hashSectionContent is mocked to return 'abc123' → matches stored hash → cache HIT
    const res = await POST(makeRequest({ bookId: BOOK_ID }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.cached).toBe(true);
    expect(body.data.adventures.hooks).toHaveLength(1);
    expect(body.estimatedCredits).toBe(0);
    expect(orchestratorHandle).not.toHaveBeenCalled();
  });

  it('delegates to orchestrator when bookId is missing in body', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: OWNER_ID } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    orchestratorHandle.mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );

    const res = await POST(makeRequest({}));

    expect(orchestratorHandle).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
  });
});
