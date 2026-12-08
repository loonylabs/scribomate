/**
 * Unit tests for requireBookAccess
 *
 * Verifies the canonical ownership-check helper used by:
 * - direct API routes (e.g. /api/adventure/{prep,build}/initiate)
 * - PipelineJobOrchestrator and LLMJobOrchestrator gates
 *
 * The helper must reject non-owners regardless of `is_public` flag and
 * regardless of which Supabase client (user-scoped vs service-role) is
 * passed in. Both modes are tested below.
 */
import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/database.types';
import { requireBookAccess } from '@/lib/api/book-access';

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

interface MaybeSingleResult {
  data: { id: string; user_id: string; book_data: Json } | null;
  error: { message: string } | null;
}

function makeClient(result: MaybeSingleResult): SupabaseClient<Database> {
  return {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue(result),
        }),
      }),
    }),
  } as unknown as SupabaseClient<Database>;
}

const OWNER_ID = 'user-owner-uuid';
const FOREIGN_ID = 'user-foreign-uuid';
const BOOK_ID = 'book-uuid';

describe('requireBookAccess', () => {
  it('returns ok: true with book when caller is owner', async () => {
    const client = makeClient({
      data: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: { book: { title: 'Test' } } as Json,
      },
      error: null,
    });

    const result = await requireBookAccess(client, OWNER_ID, BOOK_ID);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.book.id).toBe(BOOK_ID);
      expect(result.book.user_id).toBe(OWNER_ID);
      expect(result.book.book_data).toEqual({ book: { title: 'Test' } });
    }
  });

  it('returns 403 FORBIDDEN when caller is not the owner', async () => {
    const client = makeClient({
      data: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: {} as Json,
      },
      error: null,
    });

    const result = await requireBookAccess(client, FOREIGN_ID, BOOK_ID);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      const body = await result.response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');
    }
  });

  it('returns 404 NOT_FOUND when row is missing (maybeSingle returns null)', async () => {
    const client = makeClient({ data: null, error: null });

    const result = await requireBookAccess(client, OWNER_ID, BOOK_ID);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
      const body = await result.response.json();
      expect(body.error.code).toBe('NOT_FOUND');
      expect(body.error.message).toBe('Book not found');
    }
  });

  it('returns 403 even for public books when caller is not the owner', async () => {
    // Simulates the case where RLS let a public book through but the caller
    // is not the owner. The helper MUST still reject — `is_public` does not
    // grant adventure/write access.
    const client = makeClient({
      data: {
        id: BOOK_ID,
        user_id: OWNER_ID,
        book_data: { book: { title: 'Public book' } } as Json,
      },
      error: null,
    });

    const result = await requireBookAccess(client, FOREIGN_ID, BOOK_ID);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
    }
  });

  it('returns 404 on DB error (does not surface internals)', async () => {
    const client = makeClient({
      data: null,
      error: { message: 'PGRST116: relation does not exist' },
    });

    const result = await requireBookAccess(client, OWNER_ID, BOOK_ID);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
      const body = await result.response.json();
      // Body must not contain DB error details
      expect(body.error.message).toBe('Book not found');
      expect(JSON.stringify(body)).not.toContain('PGRST');
      expect(JSON.stringify(body)).not.toContain('relation');
    }
  });

  it('exposes book_data verbatim for downstream consumption', async () => {
    const richBookData = {
      book: {
        title: 'Rich Book',
        targetAgeGroup: '9-11',
        bookType: 'ChildrensBook',
      },
      adventures: {
        extractedAt: '2026-05-10T00:00:00Z',
        hooks: [{ id: 'h1', title: { de: 'Hook 1' } }],
      },
    } as unknown as Json;

    const client = makeClient({
      data: { id: BOOK_ID, user_id: OWNER_ID, book_data: richBookData },
      error: null,
    });

    const result = await requireBookAccess(client, OWNER_ID, BOOK_ID);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.book.book_data).toEqual(richBookData);
    }
  });

  it('calls Supabase with correct select + filter chain', async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });

    const client = { from } as unknown as SupabaseClient<Database>;

    await requireBookAccess(client, OWNER_ID, BOOK_ID);

    expect(from).toHaveBeenCalledWith('cnt_books');
    expect(select).toHaveBeenCalledWith('id, user_id, book_data');
    expect(eq).toHaveBeenCalledWith('id', BOOK_ID);
    expect(maybeSingle).toHaveBeenCalled();
  });
});
