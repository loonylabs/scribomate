/**
 * Common fixtures + shared test setup for live-LLM integration tests.
 *
 * Centralises the Supabase env wiring, the auth-mock, the test-user pick,
 * balance reset hooks, and the canonical small/medium book-data block so
 * each route file is just `setup() + ROUTES.forEach(it(...))`.
 */

import { beforeAll, beforeEach, afterAll, vi } from 'vitest';
import {
  LOCAL_URL,
  LOCAL_SERVICE_KEY,
  adminClient,
  checkLiveTestPreconditions,
  pickTestUser,
  ensureTestUserIsAdmin,
  resetBalance,
  cleanupTestJobs,
} from './initiate-route-helper';

process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

let mockAuthUser: { id: string; email?: string } | null = null;
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () =>
        mockAuthUser
          ? { data: { user: mockAuthUser }, error: null }
          : { data: { user: null }, error: { message: 'no user' } },
    },
    // Delegate DB queries to the live admin client (real local Supabase).
    // The ownership-gate added to PipelineJobOrchestrator + LLMJobOrchestrator
    // (commit fixing IDOR in adventure routes) needs `from('cnt_books')` to
    // be callable. The admin client is service-role, but requireBookAccess
    // does an explicit user_id check in code so RLS-bypass is safe here.
    from: (table: string) => adminClient().from(table),
  })),
}));

export interface TestContext {
  testUserId: string;
  initialCredits: number;
  skipReason: string | null;
}

export const ctx: TestContext = {
  testUserId: '',
  initialCredits: 0,
  skipReason: null,
};

const TARGET_BALANCE = 1_000_000;

/**
 * Wire the standard before/after hooks for a live-llm test file.
 * Call once at the top of the test file before any describe/it.
 */
export function setupLiveLLMSuite(label: string): void {
  beforeAll(async () => {
    ctx.skipReason = await checkLiveTestPreconditions();
    if (ctx.skipReason) {
      console.log(`[${label}] SKIP: ${ctx.skipReason}`);
      return;
    }
    const user = await pickTestUser();
    ctx.testUserId = user.userId;
    ctx.initialCredits = user.initialCredits;
    mockAuthUser = { id: ctx.testUserId, email: 'integration-test@local' };
    // Adventure prep/build routes are admin-only (requireAdmin); the picked
    // user must carry role='admin' or those live tests 403. See helper docs.
    await ensureTestUserIsAdmin(ctx.testUserId);
  });

  beforeEach(async () => {
    if (ctx.skipReason) return;
    await resetBalance(ctx.testUserId, TARGET_BALANCE);
  });

  afterAll(async () => {
    if (ctx.skipReason) return;
    await cleanupTestJobs(ctx.testUserId);
    await resetBalance(ctx.testUserId, ctx.initialCredits);
  });
}

/**
 * Canonical book data block — sufficient for all entity-creator UseCases
 * that read from `scribomateBookData.book.*`.
 */
export const fixtureBookData = {
  book: {
    bookType: 'childrens_book',
    bookLanguage: 'de',
    genre: { name: 'Kinderabenteuer', description: 'Spannende Kinder-Abenteuer' },
    setting: { name: 'Magischer Wald', description: 'Ein zauberhafter Wald' },
    audience: { ageRange: '6-9', name: 'Grundschulkinder', description: 'Junge Leser' },
    plot: { name: 'Klassische Heldenreise', description: 'Held bricht auf, kämpft, siegt' },
    narrative: { name: 'Personal-Erzähler', description: 'Aus Sicht des Helden' },
    style: { name: 'Locker-leicht', description: 'Einfache, lebendige Sprache' },
    mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen' },
  },
};

/**
 * Skip-helper for tests that share the precondition gate.
 * Returns true if the test should run, false if it should be skipped silently.
 */
export function shouldRun(label: string): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP ${label}: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

/**
 * Shared book-fixture helpers (R105 partial). Used by Pipeline live-tests
 * that need a real `cnt_books` row to satisfy FK constraints. Each test
 * creates its own book + cleans up in the same `it()`-block — no shared
 * state between tests.
 */
export async function createTestBook(opts?: { targetAgeGroup?: '2-3' | '4-6' | '7-8' | '9-11' | '12-13' }): Promise<string> {
  const { adminClient } = await import('./initiate-route-helper');
  const supabase = adminClient();
  const { data, error } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: `IntegrationTest ${Date.now()}`,
      book_data: {
        book: {
          bookType: 'childrens_book',
          language: 'de',
          ...(opts?.targetAgeGroup ? { targetAgeGroup: opts.targetAgeGroup } : {}),
        },
      },
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(`Failed to create test book: ${error?.message}`);
  return data.id as string;
}

export async function deleteTestBook(bookId: string): Promise<void> {
  const { adminClient } = await import('./initiate-route-helper');
  const supabase = adminClient();
  // Order: leaves before parent, plus tables that hold pipeline/job FKs.
  await supabase.from('sys_jobs_llm').delete().eq('book_id', bookId);
  await supabase.from('sys_jobs_pipeline').delete().eq('book_id', bookId);
  await supabase.from('cnt_book_sections').delete().eq('book_id', bookId);
  await supabase.from('sess_whiteboard').delete().eq('book_id', bookId);
  await supabase.from('cnt_books').delete().eq('id', bookId);
}

/**
 * Rich book fixture for the simple-llm + voice + preValidate-gates +
 * moment-video + insufficient-credits-pipeline + whiteboard suites
 * (R105 closer).
 *
 * Inserts:
 *   - cnt_books with full book_data (title, genre, plot, audience, language)
 *     and an empty voice_config so preValidate `CASTING_REQUIRED` can fire.
 *     With `withVoiceConfig=true`, voice_config gets adhocSpeakers seeded
 *     so voice/parse happy-path can run.
 *     With `withWhiteboardConcept=true`, book_data.book.whiteboardStoryConfig
 *     is added so whiteboard/rename-entity has a concept to operate on.
 *   - 3 cnt_book_sections rows:
 *       sectionWithDraftId       — selected_draft.content set, no summary
 *       sectionWithSummaryId     — selected_draft.content + summary.hasData=true
 *       sectionWithVoiceId       — selected_draft.content + V2 voice_assignments
 *   - With `withCharacterEntities=true`, also inserts a cnt_worlds row,
 *     2 cnt_entities (Wanda + Findus, entity_type='character') and 2
 *     cnt_book_entities linking them to the book — what voice/cast +
 *     whiteboard/rename-entity need.
 *
 * Cleanup uses `deleteTestBookWithEntities` (cascade-safe, also cleans
 * world/entities when those were seeded).
 */
export interface SimpleLlmFixture {
  bookId: string;
  sectionWithDraftId: string;
  sectionWithSummaryId: string;
  sectionWithVoiceId: string;
  /** Set when `withCharacterEntities=true` was passed. */
  worldId?: string;
  characterEntityIds?: string[];
}

export interface CreateSimpleLlmTestBookOptions {
  /**
   * When true, seed `voice_config.adhocSpeakers` so voice/parse happy-path
   * works (orchestrator's CASTING_REQUIRED gate is bypassed).
   */
  withVoiceConfig?: boolean;
  /**
   * When true, seed cnt_worlds + 2 character cnt_entities + cnt_book_entities
   * so loadBookCharacterDetails returns ≥ 2 — needed for voice/cast happy-path
   * and whiteboard/rename-entity (supportingCharacter case).
   */
  withCharacterEntities?: boolean;
  /**
   * When true, set `book_data.book.whiteboardStoryConfig.concept` with the
   * canonical Wanda/Findus concept so whiteboard/rename-entity can operate on
   * a 'bookTitle' / 'mainCharacter' / 'setting' / 'supportingCharacter' rename.
   */
  withWhiteboardConcept?: boolean;
}

const FIXTURE_DRAFT_CONTENT = [
  'Wanda stand am Rand des verzauberten Waldes, das Herz pochte ihr bis zum Hals.',
  'Plötzlich raschelte es im Unterholz und ein Fuchs mit feuerrotem Fell trat zwischen die Farne.',
  '"Hab keine Angst", sagte Findus mit ruhiger Stimme.',
].join(' ');

export async function createSimpleLlmTestBook(
  options: CreateSimpleLlmTestBookOptions = {},
): Promise<SimpleLlmFixture> {
  const { adminClient } = await import('./initiate-route-helper');
  const supabase = adminClient();

  // Optional world for character entities (cnt_entities.world_id is NOT NULL).
  let worldId: string | undefined;
  if (options.withCharacterEntities) {
    const { data: world, error: worldErr } = await supabase
      .from('cnt_worlds')
      .insert({
        user_id: ctx.testUserId,
        name: `IntegrationTest World ${Date.now()}`,
      })
      .select('id')
      .single();
    if (worldErr || !world) throw new Error(`Fixture world insert failed: ${worldErr?.message}`);
    worldId = world.id as string;
  }

  const voiceConfig = options.withVoiceConfig
    ? {
        narrator: { voiceName: 'Charon' },
        // `source: 'auto'` so voice/cast with `force: true` will re-cast
        // these speakers (manual-source entries are protected from re-cast
        // by the route's preValidate gate).
        adhocSpeakers: [
          { name: 'Wanda', aliases: ['das Mädchen'], voiceName: 'Aoede', source: 'auto' },
          { name: 'Findus', aliases: ['der Fuchs'], voiceName: 'Puck', source: 'auto' },
        ],
        updatedAt: new Date().toISOString(),
      }
    : null;

  const whiteboardStoryConfig = options.withWhiteboardConcept
    ? {
        title: 'Wanda und der sprechende Fuchs',
        concept: {
          title: 'Wanda und der sprechende Fuchs',
          premise:
            'Ein sechsjähriges Mädchen entdeckt im verzauberten Wald einen sprechenden Fuchs, der sie zu einem Geheimnis ihres Großvaters führt.',
          mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen mit roten Zöpfen' },
          supportingCharacters: [
            { name: 'Findus', role: 'Begleiter', description: 'Sprechender Fuchs mit feuerrotem Fell' },
          ],
          setting: { name: 'Verzauberter Wald', description: 'Alte Eichen, leuchtende Pilze' },
          sections: [
            { index: 0, title: 'Im verzauberten Wald', outline: 'Wanda trifft Findus.' },
          ],
        },
      }
    : undefined;

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      world_id: worldId ?? null,
      title: 'Wanda und der sprechende Fuchs',
      book_data: {
        book: {
          bookType: 'childrens_book',
          bookLanguage: 'de',
          language: 'de',
          title: 'Wanda und der sprechende Fuchs',
          genre: { name: 'Kinderabenteuer', description: 'Magisches Wald-Abenteuer' },
          setting: { name: 'Verzauberter Wald', description: 'Alte Eichen, leuchtende Pilze' },
          audience: { ageRange: '6-9', name: 'Grundschulkinder', description: 'Junge Leser' },
          plot: { name: 'Heldenreise', description: 'Wanda lernt den Mut zum Abenteuer' },
          narrative: { name: 'Personal-Erzähler', description: 'Aus Wandas Sicht' },
          style: { name: 'Locker-leicht', description: 'Lebendig und einfach' },
          mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen mit roten Zöpfen' },
          ...(whiteboardStoryConfig ? { whiteboardStoryConfig } : {}),
        },
      },
      voice_config: voiceConfig,
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`Fixture book insert failed: ${bookErr?.message}`);
  const bookId = book.id as string;

  // Character entities (cnt_entities + cnt_book_entities) — only when asked.
  const characterEntityIds: string[] = [];
  if (options.withCharacterEntities) {
    const characters = [
      {
        name: 'Wanda',
        description: 'Mutiges Mädchen mit roten Zöpfen und einem roten Mantel',
        data: {
          appearance: 'Red braided hair, green eyes, red coat',
          gender: 'female',
          traits: ['mutig', 'neugierig'],
          age: 8,
        },
      },
      {
        name: 'Findus',
        description: 'Sprechender Fuchs mit feuerrotem Fell und grünen Augen',
        data: {
          appearance: 'Talking fox with fiery red fur and green eyes',
          gender: 'male',
          traits: ['weise', 'ruhig'],
          species: 'Fuchs',
        },
      },
    ];
    for (const ch of characters) {
      const { data: entity, error: entityErr } = await supabase
        .from('cnt_entities')
        .insert({
          user_id: ctx.testUserId,
          world_id: worldId,
          entity_type: 'character',
          name: ch.name,
          description: ch.description,
          data: ch.data,
        })
        .select('id')
        .single();
      if (entityErr || !entity) throw new Error(`Fixture entity insert failed: ${entityErr?.message}`);
      const entityId = entity.id as string;
      characterEntityIds.push(entityId);

      const { error: linkErr } = await supabase
        .from('cnt_book_entities')
        .insert({ book_id: bookId, entity_id: entityId, role: 'character' });
      if (linkErr) throw new Error(`Fixture book_entity link failed: ${linkErr.message}`);
    }
  }

  // Section 1 — draft content only
  const { data: s1, error: s1Err } = await supabase
    .from('cnt_book_sections')
    .insert({
      book_id: bookId,
      name: 'Im verzauberten Wald',
      section_order: 0,
      selected_draft: { content: FIXTURE_DRAFT_CONTENT },
    })
    .select('id')
    .single();
  if (s1Err || !s1) throw new Error(`Fixture section 1 insert failed: ${s1Err?.message}`);

  // Section 2 — content + summary (for book-summary/generate)
  const { data: s2, error: s2Err } = await supabase
    .from('cnt_book_sections')
    .insert({
      book_id: bookId,
      name: 'Das Baumhaus des Großvaters',
      section_order: 1,
      selected_draft: { content: FIXTURE_DRAFT_CONTENT },
      summary: {
        hasData: true,
        plotProgression: 'Wanda folgt Findus zum versteckten Baumhaus.',
        endState: 'Sie entdecken eine alte Karte in der Rinde der ältesten Eiche.',
      },
    })
    .select('id')
    .single();
  if (s2Err || !s2) throw new Error(`Fixture section 2 insert failed: ${s2Err?.message}`);

  // Section 3 — content + V2 voice_assignments (for voice/suggest-style)
  const { data: s3, error: s3Err } = await supabase
    .from('cnt_book_sections')
    .insert({
      book_id: bookId,
      name: 'Die Karte am Baum',
      section_order: 2,
      selected_draft: { content: FIXTURE_DRAFT_CONTENT },
      voice_assignments: {
        version: 2,
        contentHash: 'fixture-hash',
        updatedAt: new Date().toISOString(),
        stylePrompt: 'Locker und freundlich',
        speakers: [
          { speaker: 'Narrator', voice: 'Charon' },
          { speaker: 'Findus', voice: 'Aoede' },
        ],
        segments: [
          {
            id: 'seg-1',
            stylePrompt: 'Tone: warm. Pace: slow.',
            turns: [
              { id: 't1', speaker: 'Narrator', text: 'Wanda stand am Rand des verzauberten Waldes.' },
              { id: 't2', speaker: 'Findus', text: 'Hab keine Angst.' },
            ],
          },
        ],
      },
    })
    .select('id')
    .single();
  if (s3Err || !s3) throw new Error(`Fixture section 3 insert failed: ${s3Err?.message}`);

  return {
    bookId,
    sectionWithDraftId: s1.id as string,
    sectionWithSummaryId: s2.id as string,
    sectionWithVoiceId: s3.id as string,
    ...(worldId ? { worldId } : {}),
    ...(characterEntityIds.length ? { characterEntityIds } : {}),
  };
}

/**
 * Cascade-safe cleanup helper that also handles the optional world +
 * character entities seeded by `createSimpleLlmTestBook({ withCharacterEntities })`.
 *
 * `cnt_book_entities` cascades from `cnt_books` deletion, but `cnt_entities`
 * + `cnt_worlds` are independent — they need explicit cleanup.
 */
export async function deleteSimpleLlmTestBook(fixture: SimpleLlmFixture): Promise<void> {
  const { adminClient } = await import('./initiate-route-helper');
  const supabase = adminClient();
  await deleteTestBook(fixture.bookId);
  if (fixture.characterEntityIds && fixture.characterEntityIds.length) {
    await supabase.from('cnt_entities').delete().in('id', fixture.characterEntityIds);
  }
  if (fixture.worldId) {
    await supabase.from('cnt_worlds').delete().eq('id', fixture.worldId);
  }
}
