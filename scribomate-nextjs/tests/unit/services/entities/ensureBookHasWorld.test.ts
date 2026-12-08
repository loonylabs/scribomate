/**
 * Tests for ensureBookHasWorld — the server-side equivalent of the
 * useEnsureBookWorld client hook. Critical for R37 because every character
 * entity requires a cnt_worlds FK target, and whiteboard books are often
 * created without a world (no book-creator wizard runs useEnsureBookWorld).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mockWorldCreate = vi.fn();
vi.mock('@/repositories/world.repository', () => ({
  createWorldRepository: () => ({ create: mockWorldCreate }),
}));

import { ensureBookHasWorld } from '@/lib/services/entities/ensureBookHasWorld';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

const USER_ID = 'user-1';
const BOOK_ID = 'book-1';

function makeSupabase(opts: {
  book?: { id?: string; user_id?: string; world_id?: string | null; title?: string } | null;
  fetchError?: { message: string } | null;
  updateError?: { message: string } | null;
}): RepositoryClient {
  const updates: Array<{ table: string; data: Record<string, unknown>; bookId: string }> = [];

  const client = {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: opts.book ?? null,
            error: opts.fetchError ?? null,
          }),
        }),
      }),
      update: (data: Record<string, unknown>) => ({
        eq: async (_col: string, bookId: string) => {
          updates.push({ table, data, bookId });
          return { error: opts.updateError ?? null };
        },
      }),
    }),
    __updates: updates,
  } as unknown as RepositoryClient & { __updates: typeof updates };

  return client;
}

describe('ensureBookHasWorld', () => {
  beforeEach(() => {
    mockWorldCreate.mockReset();
  });

  it('returns existing world_id unchanged when the book already has one', async () => {
    const supabase = makeSupabase({
      book: { id: BOOK_ID, user_id: USER_ID, world_id: 'world-xyz', title: 'T' },
    });
    const result = await ensureBookHasWorld({
      supabase,
      userId: USER_ID,
      bookId: BOOK_ID,
    });
    expect(result).toEqual({ worldId: 'world-xyz', created: false });
    expect(mockWorldCreate).not.toHaveBeenCalled();
  });

  it('creates a new world when book.world_id is null and links it', async () => {
    mockWorldCreate.mockResolvedValue({ id: 'new-world', name: "Concept Title's World" });
    const supabase = makeSupabase({
      book: { id: BOOK_ID, user_id: USER_ID, world_id: null, title: 'Fallback Title' },
    });
    const result = await ensureBookHasWorld({
      supabase,
      userId: USER_ID,
      bookId: BOOK_ID,
      bookTitle: 'Concept Title',
    });
    expect(result).toEqual({ worldId: 'new-world', created: true });
    expect(mockWorldCreate).toHaveBeenCalledWith(USER_ID, "Concept Title's World");
    const updates = (supabase as unknown as { __updates: Array<{ table: string; data: Record<string, unknown> }> }).__updates;
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ table: 'cnt_books', data: { world_id: 'new-world' } });
  });

  it('falls back to the book row title when no bookTitle override is given', async () => {
    mockWorldCreate.mockResolvedValue({ id: 'new-world' });
    const supabase = makeSupabase({
      book: { id: BOOK_ID, user_id: USER_ID, world_id: null, title: 'Row Title' },
    });
    await ensureBookHasWorld({ supabase, userId: USER_ID, bookId: BOOK_ID });
    expect(mockWorldCreate).toHaveBeenCalledWith(USER_ID, "Row Title's World");
  });

  it('throws when the book is not found', async () => {
    const supabase = makeSupabase({ book: null });
    await expect(
      ensureBookHasWorld({ supabase, userId: USER_ID, bookId: BOOK_ID }),
    ).rejects.toThrow(/not found/);
  });

  it('throws on ownership mismatch', async () => {
    const supabase = makeSupabase({
      book: { id: BOOK_ID, user_id: 'someone-else', world_id: 'w1', title: 'T' },
    });
    await expect(
      ensureBookHasWorld({ supabase, userId: USER_ID, bookId: BOOK_ID }),
    ).rejects.toThrow(/does not belong/);
  });

  it('throws when the book link update fails', async () => {
    mockWorldCreate.mockResolvedValue({ id: 'new-world' });
    const supabase = makeSupabase({
      book: { id: BOOK_ID, user_id: USER_ID, world_id: null, title: 'T' },
      updateError: { message: 'update broke' },
    });
    await expect(
      ensureBookHasWorld({ supabase, userId: USER_ID, bookId: BOOK_ID }),
    ).rejects.toThrow(/failed to link world/);
  });
});
