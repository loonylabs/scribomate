/**
 * Whiteboard Regeneration Cleanup — DB Integration Smoke Test
 *
 * Proves that `EntityCascadeService.cleanupBookForRegeneration` actually
 * persists the `book_data.illustration.{characters, sections}` reset
 * against a live Postgres. The unit tests cover branching logic; this test
 * covers the SQL that the unit-mocks gloss over.
 *
 * Skip strategy: only runs when `RUN_LOCAL_DB_TESTS=1`. Requires the local
 * Docker-Supabase to be reachable on `127.0.0.1:54321`.
 *
 *     RUN_LOCAL_DB_TESTS=1 npm test -- tests/integration/db/regeneration-cleanup.test.ts
 *
 * The test creates a synthetic book with stale `illustration.characters`,
 * stubs `@/lib/supabase/server.createClient` to return the admin client
 * (bypasses the cookie-based SSR pathway), runs the cleanup, and asserts
 * post-state. It cleans up its own rows on teardown.
 *
 * @since Whiteboard Story Regeneration — fix follow-up (post-deploy bug)
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

vi.setConfig({ testTimeout: 20000 });

let admin: SupabaseClient;
let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let testUserId: string;
let createdBookIds: string[] = [];
let createdEntityIds: string[] = [];
let createdWorldIds: string[] = [];

async function probeDb(): Promise<boolean> {
  try {
    const client = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
      auth: { persistSession: false },
    });
    const { error } = await client.from('cnt_books').select('id', { head: true }).limit(1);
    return !error;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  // Creating the user needs Docker — only behind the flag that runs these tests.
  if (!process.env.RUN_LOCAL_DB_TESTS) return;
  liveDb = await probeDb();
  if (!liveDb) return;

  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
    auth: { persistSession: false },
  });

  // A user of this file's own — the synthetic books never land in the
  // developer's library, and no other file running in parallel shares it.
  testUser = createEphemeralTestUser('regeneration-cleanup', 0);
  testUserId = testUser.id;

  // Mock the SSR client to return the admin client. The service constructs
  // its own supabase client via `await createClient()` — by intercepting
  // that, the service's deletes/updates run with admin (service-role)
  // credentials against the same DB.
  vi.doMock('@/lib/supabase/server', () => ({
    createClient: async () => admin,
  }));
  // Service also pulls a real service-role client for the sys_jobs_llm /
  // sys_jobs_pipeline deletes (RLS bypass). Reuse the test admin client.
  vi.doMock('@/lib/supabase/admin', () => ({
    getAdminClient: () => admin,
  }));
});

afterAll(async () => {
  if (!liveDb) return;
  // Clean up any stragglers
  if (createdBookIds.length > 0) {
    await admin.from('cnt_books').delete().in('id', createdBookIds);
  }
  if (createdEntityIds.length > 0) {
    await admin.from('cnt_entities').delete().in('id', createdEntityIds);
  }
  if (createdWorldIds.length > 0) {
    await admin.from('cnt_worlds').delete().in('id', createdWorldIds);
  }
  testUser?.cleanup();
});

async function setupStaleBook(): Promise<{
  bookId: string;
  worldId: string;
  staleEntityIds: string[];
}> {
  // 1. World
  const { data: world, error: worldErr } = await admin
    .from('cnt_worlds')
    .insert({ user_id: testUserId, name: 'regen-cleanup-test-world' })
    .select('id')
    .single();
  if (worldErr || !world) throw new Error(`world setup: ${worldErr?.message}`);
  createdWorldIds.push(world.id as string);

  // 2. Two stale entities (will become orphans after pivot delete)
  const { data: entA, error: entAErr } = await admin
    .from('cnt_entities')
    .insert({
      user_id: testUserId,
      world_id: world.id,
      entity_type: 'character',
      name: 'StaleFinn',
      data: {},
    })
    .select('id')
    .single();
  if (entAErr || !entA) throw new Error(`entity A setup: ${entAErr?.message}`);
  createdEntityIds.push(entA.id as string);

  const { data: entB, error: entBErr } = await admin
    .from('cnt_entities')
    .insert({
      user_id: testUserId,
      world_id: world.id,
      entity_type: 'character',
      name: 'StaleOrakia',
      data: {},
    })
    .select('id')
    .single();
  if (entBErr || !entB) throw new Error(`entity B setup: ${entBErr?.message}`);
  createdEntityIds.push(entB.id as string);

  // 3. Book with stale illustration.characters pointing at the two entities
  const staleEntityIds = [entA.id as string, entB.id as string];
  const { data: book, error: bookErr } = await admin
    .from('cnt_books')
    .insert({
      user_id: testUserId,
      title: 'regen-cleanup-test-book',
      world_id: world.id,
      book_data: {
        illustration: {
          characters: [
            { id: 'char-a', entityId: staleEntityIds[0], source: 'whiteboard' },
            { id: 'char-b', entityId: staleEntityIds[1], source: 'whiteboard' },
          ],
          sections: { 's1': { moments: [] } },
        },
        _meta: {
          version: '3.0',
          saveTime: new Date().toISOString(),
          saveCount: 1,
          currentMode: 'book',
        },
      },
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`book setup: ${bookErr?.message}`);
  createdBookIds.push(book.id as string);

  // 4. Pivot rows linking the book to the stale entities
  await admin.from('cnt_book_entities').insert([
    { book_id: book.id, entity_id: staleEntityIds[0], display_order: 0 },
    { book_id: book.id, entity_id: staleEntityIds[1], display_order: 1 },
  ]);

  return { bookId: book.id as string, worldId: world.id as string, staleEntityIds };
}

async function readIllustration(bookId: string): Promise<{
  charactersLength: number;
  sectionsKeys: number;
  saveCount: number;
}> {
  const { data, error } = await admin
    .from('cnt_books')
    .select('book_data')
    .eq('id', bookId)
    .single();
  if (error || !data) throw new Error(`read book: ${error?.message}`);
  const bookData = data.book_data as Record<string, unknown>;
  const illustration = (bookData.illustration as Record<string, unknown>) || {};
  const meta = (bookData._meta as Record<string, unknown>) || {};
  return {
    charactersLength: Array.isArray(illustration.characters)
      ? (illustration.characters as unknown[]).length
      : -1,
    sectionsKeys: Object.keys((illustration.sections as Record<string, unknown>) || {}).length,
    saveCount: (meta.saveCount as number) || 0,
  };
}

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)(
  'EntityCascadeService.cleanupBookForRegeneration (live DB)',
  () => {
    it('persistently resets illustration.characters and sections, deletes pivots + orphan entities', async () => {
      const { bookId, staleEntityIds } = await setupStaleBook();

      // Sanity: pre-state matches setup
      const pre = await readIllustration(bookId);
      expect(pre.charactersLength).toBe(2);
      expect(pre.sectionsKeys).toBe(1);
      const preSaveCount = pre.saveCount;

      const { count: prePivotCount } = await admin
        .from('cnt_book_entities')
        .select('*', { count: 'exact', head: true })
        .eq('book_id', bookId);
      expect(prePivotCount).toBe(2);

      // Run cleanup — module is dynamic-imported so the vi.doMock above
      // takes effect for THIS module load
      const { EntityCascadeService } = await import('@/lib/services/entityCascade.service');
      const result = await EntityCascadeService.cleanupBookForRegeneration(bookId, testUserId);

      // Assertions
      expect(result.errors).toEqual([]);
      expect(result.success).toBe(true);
      expect(result.reset.illustrationCharacters).toBe(true);
      expect(result.reset.illustrationSections).toBe(true);
      expect(result.deleted.pivots).toBe(2);
      expect(result.deleted.orphanEntities).toBe(2);

      // The big one: book_data.illustration.{characters, sections} must be empty
      const post = await readIllustration(bookId);
      expect(post.charactersLength).toBe(0);
      expect(post.sectionsKeys).toBe(0);
      expect(post.saveCount).toBe(preSaveCount + 1);

      // Pivots gone
      const { count: postPivotCount } = await admin
        .from('cnt_book_entities')
        .select('*', { count: 'exact', head: true })
        .eq('book_id', bookId);
      expect(postPivotCount).toBe(0);

      // Orphan entities gone
      const { data: remainingEntities } = await admin
        .from('cnt_entities')
        .select('id')
        .in('id', staleEntityIds);
      expect(remainingEntities).toHaveLength(0);
    });

    it('preserves sibling illustration sub-keys (videoDirector, etc.) during reset', async () => {
      const { bookId } = await setupStaleBook();

      // Inject a sibling sub-key that must survive the reset
      await admin
        .from('cnt_books')
        .update({
          book_data: {
            illustration: {
              characters: [{ id: 'x', entityId: 'whatever', source: 'whiteboard' }],
              sections: {},
              videoDirector: { keep: 'me' },
              sceneMapping: { also: 'keep' },
            },
            _meta: { version: '3.0', saveCount: 0, saveTime: new Date().toISOString(), currentMode: 'book' },
          },
        })
        .eq('id', bookId);

      // Need to also fix up the pivots that setupStaleBook created so that
      // canCleanup is still true (entities themselves should be unblocked)
      const { EntityCascadeService } = await import('@/lib/services/entityCascade.service');
      const result = await EntityCascadeService.cleanupBookForRegeneration(bookId, testUserId);
      expect(result.success).toBe(true);

      // Verify siblings preserved
      const { data } = await admin
        .from('cnt_books')
        .select('book_data')
        .eq('id', bookId)
        .single();
      const illustration = (data!.book_data as Record<string, unknown>).illustration as Record<
        string,
        unknown
      >;
      expect(illustration.characters).toEqual([]);
      expect(illustration.sections).toEqual({});
      expect(illustration.videoDirector).toEqual({ keep: 'me' });
      expect(illustration.sceneMapping).toEqual({ also: 'keep' });
    });

    it('does NOT delete entities that are still referenced by another book', async () => {
      const { bookId, staleEntityIds } = await setupStaleBook();

      // Create a second book that pivots one of the same entities — making it
      // non-orphan from the perspective of the cleanup check.
      const { data: otherBook } = await admin
        .from('cnt_books')
        .insert({
          user_id: testUserId,
          title: 'regen-cleanup-other-book',
          book_data: { _meta: { version: '3.0', saveCount: 0, saveTime: new Date().toISOString(), currentMode: 'book' } },
        })
        .select('id')
        .single();
      createdBookIds.push(otherBook!.id as string);
      await admin
        .from('cnt_book_entities')
        .insert({ book_id: otherBook!.id, entity_id: staleEntityIds[0], display_order: 0 });

      const { EntityCascadeService } = await import('@/lib/services/entityCascade.service');
      const result = await EntityCascadeService.cleanupBookForRegeneration(bookId, testUserId);

      // Cleanup is BLOCKED because one entity is still in another book
      expect(result.success).toBe(false);
      expect(result.errors[0]).toMatch(/blocked/i);

      // Both entities still exist (no destructive ops were run)
      const { data: remainingEntities } = await admin
        .from('cnt_entities')
        .select('id')
        .in('id', staleEntityIds);
      expect(remainingEntities).toHaveLength(2);

      // The current book's pivots are also still intact (we abort early)
      const { count: pivotCount } = await admin
        .from('cnt_book_entities')
        .select('*', { count: 'exact', head: true })
        .eq('book_id', bookId);
      expect(pivotCount).toBe(2);
    });
  }
);
