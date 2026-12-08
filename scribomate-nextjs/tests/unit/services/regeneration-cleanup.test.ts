/**
 * Tests for EntityCascadeService — Whiteboard Story Regeneration cleanup.
 *
 * Covers the two new static methods:
 *   - checkBookRegenerationDependencies
 *   - cleanupBookForRegeneration
 *
 * The supabase client is mocked with a per-table dispatcher so we can return
 * different fixtures for `cnt_books`, `cnt_book_entities`, `cnt_series_episodes`
 * etc. Repositories are stubbed to record their delete calls.
 *
 * @since Whiteboard Story Regeneration
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// =============================================================================
// Mocks (must be hoisted before importing the service under test)
// =============================================================================

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Repositories — record-only stubs
const sectionRepoDeleteByBookId = vi.fn();
const bookEntityRepoDeleteByBookId = vi.fn();
const bookDataUpdateBookData = vi.fn();
// readBookData is called twice in the new cleanup flow: once before the
// reset (for diagnostic logging) and once after (for post-write
// verification). Tests configure responses via .mockResolvedValueOnce(...).
const bookDataReadBookData = vi.fn();
const whiteboardRepoDeleteByBookId = vi.fn();

vi.mock('@/repositories/book-section.repository', () => ({
  createBookSectionRepository: vi.fn(() => ({
    deleteByBookId: sectionRepoDeleteByBookId,
    loadByBookId: vi.fn().mockResolvedValue([]),
  })),
}));

vi.mock('@/repositories/book-entity.repository', () => ({
  createBookEntityRepository: vi.fn(() => ({
    deleteByBookId: bookEntityRepoDeleteByBookId,
    loadByBookId: vi.fn().mockResolvedValue([]),
  })),
}));

vi.mock('@/repositories/book-data.repository', () => ({
  createBookDataRepository: vi.fn(() => ({
    updateBookData: bookDataUpdateBookData,
    readBookData: bookDataReadBookData,
  })),
}));

vi.mock('@/repositories/whiteboard-session.repository', () => ({
  createWhiteboardSessionRepository: vi.fn(() => ({
    deleteByBookId: whiteboardRepoDeleteByBookId,
    deleteAllByUserId: vi.fn().mockResolvedValue({ count: 0 }),
  })),
}));

vi.mock('@/lib/services/exports/exportStorage.service', () => ({
  exportStorageService: {
    deleteAllForBook: vi.fn().mockResolvedValue({ deleted: 0, errors: [] }),
    deleteAllForUser: vi.fn().mockResolvedValue({ deleted: 0, errors: [] }),
    deleteAllForSection: vi.fn().mockResolvedValue({ deleted: 0, errors: [] }),
  },
}));

vi.mock('@/lib/tti', () => ({
  deleteAllImagesForBook: vi.fn().mockResolvedValue(0),
  deleteAllImagesForUser: vi.fn().mockResolvedValue(0),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  revokeGoogleToken: vi.fn().mockResolvedValue(false),
}));

// Admin client (service-role) used by Step 6 of cleanup for sys_jobs_llm
// and sys_jobs_pipeline deletes (RLS bypass). Reuse the same chainable
// mock so tests can override per-table handlers via mockSupabase.
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => mockSupabase,
}));

// Supabase client mock — per-table dispatcher
type TableHandler = (chain: ChainState) => unknown;

interface ChainState {
  table: string;
  selectColumns?: string;
  filters: Array<{ kind: 'eq' | 'neq' | 'in'; column: string; value: unknown }>;
  countMode?: 'exact' | 'planned' | 'estimated';
  headOnly?: boolean;
  isDelete?: boolean;
  isUpdate?: boolean;
  updatePayload?: unknown;
}

interface MockSupabase {
  __setHandlers: (handlers: Record<string, TableHandler>) => void;
  __reset: () => void;
  from: (table: string) => unknown;
  auth: { getUser: ReturnType<typeof vi.fn> };
}

function createMockSupabase(): MockSupabase {
  let handlers: Record<string, TableHandler> = {};

  const buildChain = (table: string): unknown => {
    const state: ChainState = { table, filters: [] };

    const finalize = async () => {
      const handler = handlers[table];
      if (!handler) {
        throw new Error(`Unmocked supabase access: ${table}`);
      }
      return handler(state);
    };

    const chain: Record<string, unknown> = {
      select(columns?: string, opts?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
        state.selectColumns = columns;
        if (opts?.count) state.countMode = opts.count;
        if (opts?.head) state.headOnly = true;
        return chain;
      },
      eq(column: string, value: unknown) {
        state.filters.push({ kind: 'eq', column, value });
        return chain;
      },
      neq(column: string, value: unknown) {
        state.filters.push({ kind: 'neq', column, value });
        return chain;
      },
      in(column: string, value: unknown) {
        state.filters.push({ kind: 'in', column, value });
        return chain;
      },
      single() {
        return finalize();
      },
      delete(opts?: { count?: 'exact' | 'planned' | 'estimated' }) {
        state.isDelete = true;
        if (opts?.count) state.countMode = opts.count;
        return chain;
      },
      update(payload: unknown) {
        state.isUpdate = true;
        state.updatePayload = payload;
        return chain;
      },
      then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        return finalize().then(onFulfilled, onRejected);
      },
    };
    return chain;
  };

  const mock: MockSupabase = {
    __setHandlers: (h) => {
      handlers = h;
    },
    __reset: () => {
      handlers = {};
    },
    from: (table: string) => buildChain(table),
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }),
    },
  };
  return mock;
}

const mockSupabase = createMockSupabase();
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => mockSupabase),
}));

// =============================================================================
// Import service AFTER mocks
// =============================================================================

import { EntityCascadeService } from '@/lib/services/entityCascade.service';

// =============================================================================
// Test fixtures
// =============================================================================

const BOOK_ID = 'book-current';
const USER_ID = 'user-1';
const OTHER_BOOK_ID = 'book-other';
const SERIES_ID = 'series-1';
const EPISODE_ID = 'episode-1';
const ENTITY_FINN = 'entity-finn';
const ENTITY_ORAKIA = 'entity-orakia';
const ENTITY_OURA = 'entity-oura';

interface PivotFixture {
  entity_id: string;
  cnt_entities: { id: string; name: string; image_data: unknown };
}

function pivot(entityId: string, name: string, imageData: unknown = null): PivotFixture {
  return { entity_id: entityId, cnt_entities: { id: entityId, name, image_data: imageData } };
}

// =============================================================================
// checkBookRegenerationDependencies
// =============================================================================

describe('EntityCascadeService.checkBookRegenerationDependencies', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase.__reset();
  });

  it('returns canCleanup=true with empty entities when book has no pivots', async () => {
    mockSupabase.__setHandlers({
      cnt_books: (s) => {
        if (s.filters.some((f) => f.column === 'id' && f.value === BOOK_ID)) {
          return {
            data: {
              id: BOOK_ID,
              book_data: { illustration: { characters: [], sections: {} } },
            },
            error: null,
          };
        }
        return { data: null, error: { message: 'not found' } };
      },
      cnt_book_entities: () => ({ data: [], error: null }),
      cnt_book_sections: () => ({ count: 0, error: null }),
    });

    const result = await EntityCascadeService.checkBookRegenerationDependencies(BOOK_ID, USER_ID);

    expect(result.canCleanup).toBe(true);
    expect(result.entities).toEqual([]);
    expect(result.blockedBy).toEqual([]);
    expect(result.willDelete.bookEntityPivots).toBe(0);
    expect(result.willDelete.orphanEntities).toBe(0);
  });

  it('returns canCleanup=true with all entities orphan when no other-book pivots exist', async () => {
    mockSupabase.__setHandlers({
      cnt_books: () => ({
        data: {
          id: BOOK_ID,
          book_data: {
            illustration: { characters: [{ id: 'c1' }, { id: 'c2' }], sections: { s1: {} } },
          },
        },
        error: null,
      }),
      cnt_book_entities: (s) => {
        // First call: pivots for current book (with .eq('book_id', BOOK_ID))
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return {
            data: [pivot(ENTITY_FINN, 'Finn'), pivot(ENTITY_ORAKIA, 'Orakia')],
            error: null,
          };
        }
        // Second call: other-book pivots (.in('entity_id', […]).neq('book_id', …))
        if (s.filters.some((f) => f.column === 'book_id' && f.kind === 'neq')) {
          return { data: [], error: null };
        }
        return { data: [], error: null };
      },
      cnt_book_sections: () => ({ count: 3, error: null }),
    });

    const result = await EntityCascadeService.checkBookRegenerationDependencies(BOOK_ID, USER_ID);

    expect(result.canCleanup).toBe(true);
    expect(result.entities).toHaveLength(2);
    expect(result.entities.every((e) => e.isOrphan)).toBe(true);
    expect(result.entities.every((e) => e.blockingUsages.length === 0)).toBe(true);
    expect(result.willDelete.orphanEntities).toBe(2);
    expect(result.willDelete.bookSections).toBe(3);
    expect(result.willReset.illustrationCharacters).toBe(2);
    expect(result.willReset.illustrationSections).toBe(1);
  });

  it('blocks when an entity is referenced from another book (not in any series)', async () => {
    mockSupabase.__setHandlers({
      cnt_books: (s) => {
        const ids = s.filters.find((f) => f.column === 'id');
        if (ids?.kind === 'eq' && ids.value === BOOK_ID) {
          return { data: { id: BOOK_ID, book_data: {} }, error: null };
        }
        if (ids?.kind === 'in') {
          return { data: [{ id: OTHER_BOOK_ID, title: 'Anderes Buch' }], error: null };
        }
        return { data: null, error: { message: 'not found' } };
      },
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return { data: [pivot(ENTITY_FINN, 'Finn')], error: null };
        }
        if (s.filters.some((f) => f.column === 'book_id' && f.kind === 'neq')) {
          return {
            data: [{ entity_id: ENTITY_FINN, book_id: OTHER_BOOK_ID }],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      cnt_series_episodes: () => ({ data: [], error: null }),
      cnt_book_sections: () => ({ count: 0, error: null }),
    });

    const result = await EntityCascadeService.checkBookRegenerationDependencies(BOOK_ID, USER_ID);

    expect(result.canCleanup).toBe(false);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0].isOrphan).toBe(false);
    expect(result.entities[0].blockingUsages).toHaveLength(1);
    expect(result.entities[0].blockingUsages[0]).toMatchObject({
      kind: 'other-book',
      bookId: OTHER_BOOK_ID,
      bookTitle: 'Anderes Buch',
    });
    expect(result.blockedBy).toHaveLength(1);
    expect(result.blockedBy[0].entityName).toBe('Finn');
  });

  it('blocks with series-episode context when other book is in a series', async () => {
    mockSupabase.__setHandlers({
      cnt_books: (s) => {
        const ids = s.filters.find((f) => f.column === 'id');
        if (ids?.kind === 'eq' && ids.value === BOOK_ID) {
          return { data: { id: BOOK_ID, book_data: {} }, error: null };
        }
        if (ids?.kind === 'in') {
          return { data: [{ id: OTHER_BOOK_ID, title: 'Episode 2 Buch' }], error: null };
        }
        return { data: null, error: { message: 'not found' } };
      },
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return { data: [pivot(ENTITY_FINN, 'Finn')], error: null };
        }
        if (s.filters.some((f) => f.column === 'book_id' && f.kind === 'neq')) {
          return {
            data: [{ entity_id: ENTITY_FINN, book_id: OTHER_BOOK_ID }],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      cnt_series_episodes: () => ({
        data: [
          {
            id: EPISODE_ID,
            title: 'Folge 2',
            series_id: SERIES_ID,
            book_id: OTHER_BOOK_ID,
            cnt_series: { id: SERIES_ID, title: 'Finns Abenteuer' },
          },
        ],
        error: null,
      }),
      cnt_book_sections: () => ({ count: 0, error: null }),
    });

    const result = await EntityCascadeService.checkBookRegenerationDependencies(BOOK_ID, USER_ID);

    expect(result.canCleanup).toBe(false);
    expect(result.entities[0].blockingUsages[0]).toMatchObject({
      kind: 'series-episode',
      episodeId: EPISODE_ID,
      seriesId: SERIES_ID,
      seriesTitle: 'Finns Abenteuer',
    });
    expect(result.blockedBy[0].usage).toContain('Finns Abenteuer');
  });

  it('marks hasWorldImage true when image_data has non-empty images array (info-only, does not block)', async () => {
    mockSupabase.__setHandlers({
      cnt_books: () => ({ data: { id: BOOK_ID, book_data: {} }, error: null }),
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return {
            data: [pivot(ENTITY_OURA, 'Oura', { images: [{ storagePath: 'x' }], activeImageIndex: 0 })],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      cnt_book_sections: () => ({ count: 0, error: null }),
    });

    const result = await EntityCascadeService.checkBookRegenerationDependencies(BOOK_ID, USER_ID);

    expect(result.canCleanup).toBe(true);
    expect(result.entities[0].hasWorldImage).toBe(true);
    expect(result.entities[0].isOrphan).toBe(true);
  });
});

// =============================================================================
// cleanupBookForRegeneration
// =============================================================================

describe('EntityCascadeService.cleanupBookForRegeneration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase.__reset();
    sectionRepoDeleteByBookId.mockResolvedValue({ success: true, count: 3 });
    bookEntityRepoDeleteByBookId.mockResolvedValue({ success: true, count: 2 });
    bookDataUpdateBookData.mockResolvedValue(undefined);
    // Default: pre-read has stale chars+sections, post-read is clean (success).
    // Individual tests can override with .mockResolvedValueOnce(...) chains.
    bookDataReadBookData.mockReset();
    bookDataReadBookData
      .mockResolvedValueOnce({
        bookData: { illustration: { characters: [{ id: 'c1' }, { id: 'c2' }], sections: { s1: {} } } },
        worldId: null,
      })
      .mockResolvedValueOnce({
        bookData: { illustration: { characters: [], sections: {} } },
        worldId: null,
      });
  });

  function setupHappyPath() {
    mockSupabase.__setHandlers({
      cnt_books: () => ({
        data: { id: BOOK_ID, book_data: { illustration: { characters: [{ id: 'c1' }] } } },
        error: null,
      }),
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return {
            data: [pivot(ENTITY_FINN, 'Finn'), pivot(ENTITY_ORAKIA, 'Orakia')],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      cnt_book_sections: () => ({ count: 3, error: null }),
      sys_jobs_export: (s) => {
        if (s.isDelete) return { count: 5, error: null };
        return { data: [], error: null };
      },
      sys_jobs_llm: (s) => {
        if (s.isDelete) return { count: 1, error: null };
        return { data: [], error: null };
      },
      sys_jobs_pipeline: (s) => {
        if (s.isDelete) return { count: 0, error: null };
        return { data: [], error: null };
      },
      cnt_entities: (s) => {
        if (s.isDelete) return { count: 2, error: null };
        return { data: [], error: null };
      },
    });
  }

  it('happy path: invokes all 5 destructive steps with correct counts', async () => {
    setupHappyPath();

    const result = await EntityCascadeService.cleanupBookForRegeneration(BOOK_ID, USER_ID);

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.deleted).toEqual({
      pivots: 2,
      orphanEntities: 2,
      sections: 3,
      exportJobs: 5,
    });
    expect(result.reset).toEqual({
      illustrationCharacters: true,
      illustrationSections: true,
    });

    expect(sectionRepoDeleteByBookId).toHaveBeenCalledWith(BOOK_ID);
    expect(bookEntityRepoDeleteByBookId).toHaveBeenCalledWith(BOOK_ID);
    expect(bookDataUpdateBookData).toHaveBeenCalledWith(BOOK_ID, expect.any(Function));

    // Verify the updater resets characters/sections while preserving siblings
    const updater = bookDataUpdateBookData.mock.calls[0][1] as (cur: Record<string, unknown>) => Record<string, unknown>;
    const updated = updater({
      illustration: {
        characters: [{ id: 'old' }],
        sections: { s1: {} },
        videoDirector: { keep: 'me' },
      },
      otherTopLevel: 'untouched',
    });
    const ill = updated.illustration as Record<string, unknown>;
    expect(ill.characters).toEqual([]);
    expect(ill.sections).toEqual({});
    expect(ill.videoDirector).toEqual({ keep: 'me' });
    expect(updated.otherTopLevel).toBe('untouched');
  });

  it('FATAL: aborts without destructive ops when book_data reset throws', async () => {
    setupHappyPath();
    // Override updateBookData to throw — simulates RLS-block, network error,
    // or any other DB-write failure.
    bookDataUpdateBookData.mockRejectedValue(new Error('write rejected'));

    const result = await EntityCascadeService.cleanupBookForRegeneration(BOOK_ID, USER_ID);

    expect(result.success).toBe(false);
    expect(result.errors[0]).toMatch(/^FATAL:/);
    expect(result.errors[0]).toContain('write rejected');
    expect(result.deleted).toEqual({ pivots: 0, orphanEntities: 0, sections: 0, exportJobs: 0 });
    expect(result.reset).toEqual({
      illustrationCharacters: false,
      illustrationSections: false,
    });
    // Critical: NO destructive ops happen after the FATAL fail.
    expect(sectionRepoDeleteByBookId).not.toHaveBeenCalled();
    expect(bookEntityRepoDeleteByBookId).not.toHaveBeenCalled();
  });

  it('FATAL: aborts when post-write verification finds stale chars (silent persistence failure)', async () => {
    setupHappyPath();
    // Simulates the production bug: updateBookData "succeeds" (no throw) but
    // the write was silently filtered by RLS or otherwise didn't land.
    // Post-read returns the same stale state as pre-read.
    bookDataReadBookData.mockReset();
    bookDataReadBookData
      .mockResolvedValueOnce({
        bookData: { illustration: { characters: [{ id: 'stale-1' }], sections: { s1: {} } } },
        worldId: null,
      })
      .mockResolvedValueOnce({
        bookData: { illustration: { characters: [{ id: 'stale-1' }], sections: { s1: {} } } },
        worldId: null,
      });

    const result = await EntityCascadeService.cleanupBookForRegeneration(BOOK_ID, USER_ID);

    expect(result.success).toBe(false);
    expect(result.errors[0]).toMatch(/^FATAL:/);
    expect(result.errors[0]).toContain('Post-write verification failed');
    expect(result.errors[0]).toContain('characters.length=1');
    expect(sectionRepoDeleteByBookId).not.toHaveBeenCalled();
    expect(bookEntityRepoDeleteByBookId).not.toHaveBeenCalled();
  });

  it('aborts without destructive ops when defensive re-check is blocked', async () => {
    mockSupabase.__setHandlers({
      cnt_books: (s) => {
        const idFilter = s.filters.find((f) => f.column === 'id');
        if (idFilter?.kind === 'eq' && idFilter.value === BOOK_ID) {
          return { data: { id: BOOK_ID, book_data: {} }, error: null };
        }
        if (idFilter?.kind === 'in') {
          return { data: [{ id: OTHER_BOOK_ID, title: 'Anderes Buch' }], error: null };
        }
        return { data: null, error: { message: 'not found' } };
      },
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return { data: [pivot(ENTITY_FINN, 'Finn')], error: null };
        }
        return { data: [{ entity_id: ENTITY_FINN, book_id: OTHER_BOOK_ID }], error: null };
      },
      cnt_book_sections: () => ({ count: 0, error: null }),
      cnt_series_episodes: () => ({ data: [], error: null }),
    });

    const result = await EntityCascadeService.cleanupBookForRegeneration(BOOK_ID, USER_ID);

    expect(result.success).toBe(false);
    expect(result.errors[0]).toContain('blocked');
    expect(result.deleted).toEqual({ pivots: 0, orphanEntities: 0, sections: 0, exportJobs: 0 });
    expect(sectionRepoDeleteByBookId).not.toHaveBeenCalled();
    expect(bookEntityRepoDeleteByBookId).not.toHaveBeenCalled();
    expect(bookDataUpdateBookData).not.toHaveBeenCalled();
  });

  it('continues remaining steps when sys_jobs_export deletion fails', async () => {
    setupHappyPath();
    // Override sys_jobs_export to fail
    const originalHandler = mockSupabase.from('cnt_books');
    mockSupabase.__setHandlers({
      cnt_books: () => ({
        data: { id: BOOK_ID, book_data: { illustration: { characters: [{ id: 'c1' }] } } },
        error: null,
      }),
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return { data: [pivot(ENTITY_FINN, 'Finn')], error: null };
        }
        return { data: [], error: null };
      },
      cnt_book_sections: () => ({ count: 1, error: null }),
      sys_jobs_export: () => ({ error: { message: 'permission denied' } }),
      sys_jobs_llm: (s) => {
        if (s.isDelete) return { count: 0, error: null };
        return { data: [], error: null };
      },
      sys_jobs_pipeline: (s) => {
        if (s.isDelete) return { count: 0, error: null };
        return { data: [], error: null };
      },
      cnt_entities: (s) => {
        if (s.isDelete) return { count: 1, error: null };
        return { data: [], error: null };
      },
    });

    const result = await EntityCascadeService.cleanupBookForRegeneration(BOOK_ID, USER_ID);

    expect(result.success).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/export jobs/);
    // But subsequent steps still executed
    expect(sectionRepoDeleteByBookId).toHaveBeenCalled();
    expect(bookEntityRepoDeleteByBookId).toHaveBeenCalled();
    expect(bookDataUpdateBookData).toHaveBeenCalled();
    void originalHandler;
  });

  it('passes only orphan IDs to cnt_entities delete (filter by user_id)', async () => {
    let capturedDeleteState: ChainState | null = null;

    mockSupabase.__setHandlers({
      cnt_books: () => ({
        data: { id: BOOK_ID, book_data: { illustration: {} } },
        error: null,
      }),
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return {
            data: [pivot(ENTITY_FINN, 'Finn'), pivot(ENTITY_ORAKIA, 'Orakia')],
            error: null,
          };
        }
        // Other-book check: Orakia is referenced in OTHER_BOOK_ID, Finn is not
        return {
          data: [{ entity_id: ENTITY_ORAKIA, book_id: OTHER_BOOK_ID }],
          error: null,
        };
      },
      cnt_books_join: () => ({ data: [{ id: OTHER_BOOK_ID, title: 'X' }], error: null }),
      cnt_series_episodes: () => ({ data: [], error: null }),
      cnt_book_sections: () => ({ count: 0, error: null }),
      sys_jobs_export: () => ({ count: 0, error: null }),
      cnt_entities: (s) => {
        if (s.isDelete) {
          capturedDeleteState = s;
          return { count: 1, error: null };
        }
        return { data: [], error: null };
      },
    });

    // Set up cnt_books to return both book auth-check AND other-books title lookup.
    // The handler for cnt_books returns either based on filter shape.
    mockSupabase.__setHandlers({
      cnt_books: (s) => {
        const idFilter = s.filters.find((f) => f.column === 'id');
        if (idFilter?.kind === 'eq' && idFilter.value === BOOK_ID) {
          return { data: { id: BOOK_ID, book_data: { illustration: {} } }, error: null };
        }
        if (idFilter?.kind === 'in') {
          return { data: [{ id: OTHER_BOOK_ID, title: 'X' }], error: null };
        }
        return { data: null, error: { message: 'not found' } };
      },
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return {
            data: [pivot(ENTITY_FINN, 'Finn'), pivot(ENTITY_ORAKIA, 'Orakia')],
            error: null,
          };
        }
        return {
          data: [{ entity_id: ENTITY_ORAKIA, book_id: OTHER_BOOK_ID }],
          error: null,
        };
      },
      cnt_series_episodes: () => ({ data: [], error: null }),
      cnt_book_sections: () => ({ count: 0, error: null }),
      sys_jobs_export: () => ({ count: 0, error: null }),
      cnt_entities: (s) => {
        if (s.isDelete) {
          capturedDeleteState = s;
          return { count: 1, error: null };
        }
        return { data: [], error: null };
      },
    });

    // Orakia is blocked → cleanup should abort BEFORE reaching cnt_entities delete.
    // To exercise the orphan-filter path, reroute Orakia to be orphan instead
    // by re-setting handlers without other-book pivots.
    mockSupabase.__setHandlers({
      cnt_books: (s) => {
        const idFilter = s.filters.find((f) => f.column === 'id');
        if (idFilter?.kind === 'eq' && idFilter.value === BOOK_ID) {
          return { data: { id: BOOK_ID, book_data: { illustration: {} } }, error: null };
        }
        return { data: null, error: { message: 'not found' } };
      },
      sys_jobs_llm: (s) => {
        if (s.isDelete) return { count: 0, error: null };
        return { data: [], error: null };
      },
      sys_jobs_pipeline: (s) => {
        if (s.isDelete) return { count: 0, error: null };
        return { data: [], error: null };
      },
      cnt_book_entities: (s) => {
        const eqBookId = s.filters.find((f) => f.column === 'book_id' && f.kind === 'eq');
        if (eqBookId?.value === BOOK_ID) {
          return {
            data: [pivot(ENTITY_FINN, 'Finn'), pivot(ENTITY_ORAKIA, 'Orakia')],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      cnt_series_episodes: () => ({ data: [], error: null }),
      cnt_book_sections: () => ({ count: 0, error: null }),
      sys_jobs_export: () => ({ count: 0, error: null }),
      cnt_entities: (s) => {
        if (s.isDelete) {
          capturedDeleteState = s;
          return { count: 2, error: null };
        }
        return { data: [], error: null };
      },
    });

    const result = await EntityCascadeService.cleanupBookForRegeneration(BOOK_ID, USER_ID);
    expect(result.success).toBe(true);

    expect(capturedDeleteState).not.toBeNull();
    const finalState = capturedDeleteState as unknown as ChainState;
    expect(finalState.isDelete).toBe(true);
    const inFilter = finalState.filters.find((f) => f.kind === 'in' && f.column === 'id');
    expect(inFilter).toBeDefined();
    expect(new Set(inFilter!.value as string[])).toEqual(new Set([ENTITY_FINN, ENTITY_ORAKIA]));
    const userFilter = finalState.filters.find((f) => f.kind === 'eq' && f.column === 'user_id');
    expect(userFilter?.value).toBe(USER_ID);
  });
});
