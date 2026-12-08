/**
 * Live-LLM Integration Tests — Illustration /initiate routes
 *
 * Covers the LLM-only illustration routes (no real image upload required):
 *   - extract-characters
 *   - extract-protagonist
 *   - extract-section-moments
 *   - generate-character-prompt
 *   - generate-moment-prompt
 *   - interpolate-prompts
 *   - translate-protagonist
 *   - discover-section-moment
 *   - reassign-moment-location
 *   - compose-moment-ref-prompt
 *
 * Routes excluded (vision-LLM, need real image upload):
 *   - describe-image
 *   - analyze-moment-ref
 *   - discover-image-elements
 *
 * All tests share a single fixture book/section owned by the test user, so
 * RLS / ownership checks (e.g. ensureBookHasWorld) succeed inside
 * domainPersistence. The fixture is rolled back in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';
import { adminClient, runInitiateLiveTest, TEST_MODEL } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';

setupLiveLLMSuite('illustration');

let fixtureBookId: string | null = null;
let fixtureSectionId: string | null = null;

const FIXTURE_STORY_TITLE = 'Wanda und der sprechende Fuchs';

const FIXTURE_SECTION_TITLE = 'Im verzauberten Wald';
const FIXTURE_SECTION_CONTENT = [
  'Wanda, ein sechsjähriges Mädchen mit roten Zöpfen und einem roten Mantel, stand am Rand des verzauberten Waldes.',
  'Die Sonne fiel in goldenen Streifen durch die alten Eichen, und die Luft roch nach Moos und wildem Thymian.',
  'Plötzlich raschelte es im Unterholz. Ein Fuchs mit feuerrotem Fell und grünen Augen trat zwischen die Farne.',
  '"Hab keine Angst", sagte der Fuchs mit ruhiger Stimme. "Ich heiße Findus, und ich kenne den Weg zum verborgenen Baumhaus deines Großvaters."',
  'Wanda kniete sich hin, das Herz klopfte ihr bis zum Hals. "Mein Großvater? Er ist doch... vor zwei Jahren gestorben."',
  'Findus neigte den Kopf zur Seite. "Er hat etwas für dich hinterlassen. Eine Karte, eingeritzt in die Rinde des ältesten Baumes."',
  'Sie folgte dem Fuchs einen schmalen Pfad entlang, vorbei an leuchtenden Pilzen und tanzenden Glühwürmchen.',
  'Nach einer Weile kamen sie zu einer Lichtung. Hoch oben in einer mächtigen Eiche hing ein altes Baumhaus, von Efeu überwachsen.',
].join(' ');

const FIXTURE_PREMISE =
  'Ein sechsjähriges Mädchen namens Wanda entdeckt im verzauberten Wald einen sprechenden Fuchs, der sie zum versteckten Baumhaus ihres verstorbenen Großvaters führt. Dort findet sie eine geheimnisvolle Karte und Zeichnungen, die sie auf eine Reise zu sich selbst schicken.';

const FIXTURE_CHARACTERS_FOR_MOMENTS = [
  { id: 'char-wanda', name: 'Wanda' },
  { id: 'char-findus', name: 'Findus' },
];

const FIXTURE_CHARACTERS_FOR_PROMPT = [
  {
    name: 'Wanda',
    visualDescription: 'Six-year-old girl with red braids and a red coat',
  },
  {
    name: 'Findus',
    visualDescription: 'Talking fox with fiery red fur and green eyes',
  },
];

beforeAll(async () => {
  if (ctx.skipReason) return;
  const supabase = adminClient();

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: `IntegrationTest Illustration ${Date.now()}`,
      book_data: { book: { bookType: 'childrens_book', language: 'de' } },
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`Fixture book insert failed: ${bookErr?.message}`);
  fixtureBookId = book.id as string;

  const { data: section, error: sectionErr } = await supabase
    .from('cnt_book_sections')
    .insert({
      book_id: fixtureBookId,
      name: FIXTURE_SECTION_TITLE,
      section_order: 0,
    })
    .select('id')
    .single();
  if (sectionErr || !section) throw new Error(`Fixture section insert failed: ${sectionErr?.message}`);
  fixtureSectionId = section.id as string;
});

afterAll(async () => {
  if (ctx.skipReason) return;
  const supabase = adminClient();
  if (fixtureBookId) {
    // Clean up entity-related rows that may have been created via domainPersistence
    await supabase.from('cnt_book_entities').delete().eq('book_id', fixtureBookId);
    await supabase.from('cnt_book_sections').delete().eq('book_id', fixtureBookId);
    // Worlds + entities link to the user — find world(s) for this book
    const { data: bookRow } = await supabase
      .from('cnt_books')
      .select('world_id')
      .eq('id', fixtureBookId)
      .single();
    await supabase.from('cnt_books').delete().eq('id', fixtureBookId);
    const worldId = (bookRow as { world_id?: string } | null)?.world_id;
    if (worldId) {
      await supabase.from('cnt_entities').delete().eq('world_id', worldId);
      await supabase.from('cnt_worlds').delete().eq('id', worldId);
    }
  }
});

describe('illustration /initiate (live) — schreib-politik regression guard', () => {
  it.skip('REGRESSION GUARD: extract-characters MUST NOT touch pre-existing data.persona', async () => {
    // SKIPPED — extract-characters is now a two-phase pipeline (Visual →
    // Persona-Pass-2). The single-call route this test imports has been
    // removed; `runInitiateLiveTest` only knows how to drive single-call
    // routes. Equivalent regression coverage lives in the Vitest API-suite
    // (`tests/api/ai/illustration/extract-characters-pipeline.test.ts`,
    // mocked LLM). A live-Pipeline harness for this suite is tracked as a
    // follow-up R-Item — running ~2 LLM calls per test on the live suite
    // doubles the cost.
    if (!shouldRun('illustration/extract-characters')) return;

    const supabase = adminClient();

    // Plant a Krümel-style entity with a sentinel persona.
    const sentinelTraits = ['SENTINEL-gerissen', 'SENTINEL-mutig'];
    const sentinelPersona = {
      traits: sentinelTraits,
      speakingStyle: 'SENTINEL-lebhaft',
      sourceUseCase: 'extract-character-persona',
      updatedAt: '2026-03-15T00:00:00.000Z',
    };
    // Resolve world for fixture book — the existing beforeAll creates the
    // book without a world_id (that's how the production-flow handles
    // story-spark books pre-Advanced-mode). For our sentinel-plant we
    // need a world FK target, so we create one inline and link it to
    // the book. ensureBookHasWorld does the same thing in production
    // but it's server-side; here we do the equivalent direct insert.
    const { data: bookRow } = await supabase
      .from('cnt_books')
      .select('world_id, user_id')
      .eq('id', fixtureBookId)
      .single();
    let worldId = (bookRow as { world_id?: string } | null)?.world_id;
    if (!worldId) {
      const { data: world, error: worldErr } = await supabase
        .from('cnt_worlds')
        .insert({
          user_id: ctx.testUserId,
          name: `IntegrationTest Illustration World ${Date.now()}`,
          description: 'Live race-test fixture world',
        })
        .select('id')
        .single();
      if (worldErr || !world) throw new Error(`World fixture insert failed: ${worldErr?.message}`);
      worldId = world.id as string;
      await supabase.from('cnt_books').update({ world_id: worldId }).eq('id', fixtureBookId);
    }

    const { data: planted, error: plantErr } = await supabase
      .from('cnt_entities')
      .insert({
        user_id: ctx.testUserId,
        world_id: worldId,
        entity_type: 'character',
        name: 'Wanda',
        description: 'Sechs-jähriges Mädchen mit roten Zöpfen.',
        data: {
          gender: 'female',
          species: 'Mensch',
          isProtagonist: true,
          persona: sentinelPersona,
        },
      })
      .select('id, updated_at')
      .single();
    if (plantErr || !planted) throw new Error(`Sentinel plant failed: ${plantErr?.message}`);
    // Pivot so the visual route's body.bookId path resolves.
    await supabase.from('cnt_book_entities').insert({
      book_id: fixtureBookId,
      entity_id: planted.id,
      role: 'protagonist',
      display_order: 0,
    });

    // Run extract-characters live — same body shape as the existing happy-path test.
    // Skipped test — point at the new pipeline route so TypeScript can
    // resolve the import. The handler shape is incompatible with
    // `runInitiateLiveTest` (single-call vs pipeline), which is exactly
    // why this test is `it.skip`.
    const mod = await import('@/app/api/ai/illustration/extract-characters/pipeline/initiate/route');
    await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/extract-characters/initiate',
      body: {
        bookId: fixtureBookId,
        storyTitle: FIXTURE_STORY_TITLE,
        premise: FIXTURE_PREMISE,
        sections: [{ title: FIXTURE_SECTION_TITLE, content: FIXTURE_SECTION_CONTENT }],
        mode: 'all-characters',
        source: 'whiteboard',
        bookLanguage: 'de',
        mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen', gender: 'female' },
        supportingCharacters: [
          { name: 'Findus', role: 'sidekick', species: 'Fuchs', gender: 'male' },
        ],
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });

    // DRILL-DOWN: read Wanda back and verify persona sentinel is unchanged.
    const { data: after, error: readErr } = await supabase
      .from('cnt_entities')
      .select('data, description')
      .eq('id', planted.id)
      .single();
    expect(readErr).toBeNull();
    const afterData = (after!.data ?? {}) as Record<string, unknown>;
    const afterPersona = afterData.persona as Record<string, unknown> | undefined;
    expect(afterPersona, 'persona must still exist').toBeDefined();
    expect(afterPersona!.traits).toEqual(sentinelTraits);
    expect(afterPersona!.speakingStyle).toBe('SENTINEL-lebhaft');
    expect(afterPersona!.sourceUseCase).toBe('extract-character-persona');
    expect(afterPersona!.updatedAt).toBe('2026-03-15T00:00:00.000Z');

    // Identity should be preserved (write-if-empty; existing wins).
    expect(afterData.gender).toBe('female');
    expect(afterData.species).toBe('Mensch');

    // Description should NOT have been overwritten by Visual-extract
    // (Visual-extract is forbidden from touching entity-root description).
    expect(after!.description).toBe('Sechs-jähriges Mädchen mit roten Zöpfen.');

    // Visual sub-object SHOULD have been written by the visual-extract.
    const afterVisual = afterData.visual as Record<string, unknown> | undefined;
    expect(afterVisual, 'visual must exist after extract-characters').toBeDefined();
    expect(afterVisual!.sourceUseCase).toBe('extract-character-visual');
  });
});

describe('illustration /initiate (live) — extract routes', () => {
  it.skip('extract-characters — happy path (whiteboard / all-characters)', async () => {
    // SKIPPED — see regression-guard test above for the full reasoning.
    // Pipeline-level coverage is in the Vitest API-suite.
    if (!shouldRun('illustration/extract-characters')) return;
    // Skipped test — point at the new pipeline route so TypeScript can
    // resolve the import. The handler shape is incompatible with
    // `runInitiateLiveTest` (single-call vs pipeline), which is exactly
    // why this test is `it.skip`.
    const mod = await import('@/app/api/ai/illustration/extract-characters/pipeline/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/extract-characters/initiate',
      body: {
        bookId: fixtureBookId,
        storyTitle: FIXTURE_STORY_TITLE,
        premise: FIXTURE_PREMISE,
        sections: [
          { title: FIXTURE_SECTION_TITLE, content: FIXTURE_SECTION_CONTENT },
        ],
        mode: 'all-characters',
        source: 'whiteboard',
        bookLanguage: 'de',
        mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen', gender: 'female' },
        supportingCharacters: [
          { name: 'Findus', role: 'sidekick', species: 'Fuchs', gender: 'male' },
        ],
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/extract-characters] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('extract-protagonist — happy path (mira-cards / protagonist-plus)', async () => {
    if (!shouldRun('illustration/extract-protagonist')) return;
    const mod = await import('@/app/api/ai/illustration/extract-protagonist/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/extract-protagonist/initiate',
      body: {
        bookId: fixtureBookId,
        storyTitle: FIXTURE_STORY_TITLE,
        premise: FIXTURE_PREMISE,
        sections: [
          { title: FIXTURE_SECTION_TITLE, content: FIXTURE_SECTION_CONTENT },
        ],
        mode: 'protagonist-plus',
        source: 'mira-cards',
        bookLanguage: 'de',
        mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen', gender: 'female' },
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/extract-protagonist] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('extract-section-moments — happy path', async () => {
    if (!shouldRun('illustration/extract-section-moments')) return;
    const mod = await import('@/app/api/ai/illustration/extract-section-moments/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/extract-section-moments/initiate',
      body: {
        bookId: fixtureBookId,
        sectionId: fixtureSectionId,
        section: { title: FIXTURE_SECTION_TITLE, content: FIXTURE_SECTION_CONTENT },
        sectionIndex: 0,
        totalSections: 1,
        characters: FIXTURE_CHARACTERS_FOR_MOMENTS,
        storyTitle: FIXTURE_STORY_TITLE,
        momentDensity: 'standard',
        previousSections: [],
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/extract-section-moments] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('discover-section-moment — happy path', async () => {
    if (!shouldRun('illustration/discover-section-moment')) return;
    const mod = await import('@/app/api/ai/illustration/discover-section-moment/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/discover-section-moment/initiate',
      body: {
        bookId: fixtureBookId,
        sectionId: fixtureSectionId,
        section: { title: FIXTURE_SECTION_TITLE, content: FIXTURE_SECTION_CONTENT },
        existingMoments: [],
        characters: FIXTURE_CHARACTERS_FOR_MOMENTS,
        storyTitle: FIXTURE_STORY_TITLE,
        previousSections: [],
        sectionIndex: 0,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/discover-section-moment] reserved=${report.reserved}, actual=${report.actual}`);
  });
});

describe('illustration /initiate (live) — prompt generation routes', () => {
  it('generate-character-prompt — happy path', async () => {
    if (!shouldRun('illustration/generate-character-prompt')) return;
    const mod = await import('@/app/api/ai/illustration/generate-character-prompt/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/generate-character-prompt/initiate',
      body: {
        bookId: fixtureBookId,
        characterName: 'Wanda',
        visualDescription:
          'Six-year-old girl with red braids, bright blue eyes, wearing a red wool coat and dark blue jeans, with brown leather boots.',
        details: {
          appearance: 'Red braided hair, blue eyes, freckles on cheeks',
          clothing: 'Red wool coat, blue jeans, brown leather boots',
          distinctiveFeatures: 'Small silver locket from her grandfather',
          age: '8 years',
          personality: 'Brave, curious, kind-hearted',
        },
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/generate-character-prompt] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('generate-moment-prompt — happy path', async () => {
    if (!shouldRun('illustration/generate-moment-prompt')) return;
    const mod = await import('@/app/api/ai/illustration/generate-moment-prompt/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/generate-moment-prompt/initiate',
      body: {
        bookId: fixtureBookId,
        momentDescription:
          'Wanda kneels at the edge of the enchanted forest as Findus, the talking fox with fiery red fur, emerges from the ferns and speaks to her gently.',
        visualElements: ['ancient oak trees', 'golden sunlight rays', 'moss-covered ground'],
        mood: 'magical, hopeful, slightly mysterious',
        cameraPerspective: 'medium shot, eye level with the kneeling girl',
        characters: FIXTURE_CHARACTERS_FOR_PROMPT,
        storyTitle: FIXTURE_STORY_TITLE,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/generate-moment-prompt] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('interpolate-prompts — happy path', async () => {
    if (!shouldRun('illustration/interpolate-prompts')) return;
    const mod = await import('@/app/api/ai/illustration/interpolate-prompts/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/interpolate-prompts/initiate',
      body: {
        bookId: fixtureBookId,
        startPrompt:
          'A young girl with red coat standing at the edge of an enchanted forest, golden sunlight, looking surprised',
        endPrompt:
          'The same young girl kneeling on moss-covered ground, smiling gently at a red fox who is sitting in front of her',
        numberOfImages: 3,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/interpolate-prompts] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('translate-protagonist — happy path', async () => {
    if (!shouldRun('illustration/translate-protagonist')) return;
    const mod = await import('@/app/api/ai/illustration/translate-protagonist/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/translate-protagonist/initiate',
      body: {
        bookId: fixtureBookId,
        character: {
          id: 'char-wanda',
          name: 'Wanda',
          visualDescription:
            'Sechsjähriges Mädchen mit roten Zöpfen, blauen Augen und Sommersprossen, trägt einen roten Wollmantel und blaue Jeans mit braunen Lederstiefeln.',
          source: 'mira-cards',
        },
        sourceLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/translate-protagonist] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('reassign-moment-location — happy path', async () => {
    if (!shouldRun('illustration/reassign-moment-location')) return;
    const mod = await import('@/app/api/ai/illustration/reassign-moment-location/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/reassign-moment-location/initiate',
      body: {
        bookId: fixtureBookId,
        sectionId: fixtureSectionId,
        moment: {
          id: 'moment-1',
          title: 'Begegnung mit Findus',
          description:
            'Wanda kniet im Farn und hört dem sprechenden Fuchs Findus zu, der ihr von ihrem Großvater erzählt.',
          cameraPerspective: 'medium shot, eye level',
          mood: 'mysterious, hopeful',
        },
        currentLocation: {
          id: 'loc-clearing',
          name: 'Lichtung mit Baumhaus',
          description: 'Eine Lichtung mit einem alten Baumhaus in einer mächtigen Eiche',
        },
        availableLocations: [
          {
            id: 'loc-forest-edge',
            name: 'Waldrand',
            description: 'Der Rand des verzauberten Waldes mit alten Eichen und Sonnenstrahlen',
          },
          {
            id: 'loc-clearing',
            name: 'Lichtung mit Baumhaus',
            description: 'Eine Lichtung mit einem alten Baumhaus in einer mächtigen Eiche',
          },
          {
            id: 'loc-path',
            name: 'Schmaler Pfad',
            description: 'Ein schmaler Waldpfad mit leuchtenden Pilzen und Glühwürmchen',
          },
        ],
        sectionContent: FIXTURE_SECTION_CONTENT,
        storyTitle: FIXTURE_STORY_TITLE,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/reassign-moment-location] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('compose-moment-ref-prompt — happy path', async () => {
    if (!shouldRun('illustration/compose-moment-ref-prompt')) return;
    const mod = await import('@/app/api/ai/illustration/compose-moment-ref-prompt/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/illustration/compose-moment-ref-prompt/initiate',
      // Worst-case: lite-call (15-30s) + 2 retries escalating to the allround
      // tier (retries=2 + retryTier in usecase.config.illustration.ts) can land
      // in the 90-150s range. Default 120s test timeout is too tight.
      timeoutMs: 180_000,
      body: {
        bookId: fixtureBookId,
        sectionText: FIXTURE_SECTION_CONTENT,
        momentDescription:
          'Wanda kneels in the ferns and listens as Findus the talking fox tells her about her grandfather.',
        selectedElements: [
          {
            name: 'ancient oak tree',
            visualDescription: 'A massive ancient oak with twisted branches and golden bark',
            category: 'environment',
            isShared: true,
            matchReasoning: 'Same enchanted forest setting',
          },
          {
            name: 'golden sunlight',
            visualDescription: 'Warm golden rays piercing through the canopy',
            category: 'lighting',
            isShared: true,
          },
        ],
        deselectedElements: [
          {
            name: 'unrelated castle',
            visualDescription: 'A medieval stone castle in the distance',
            category: 'environment',
            isShared: false,
            matchReasoning: 'Not part of this scene',
          },
        ],
        characters: FIXTURE_CHARACTERS_FOR_PROMPT,
        visualElements: ['ferns', 'moss-covered ground'],
        mood: 'magical, hopeful',
        cameraPerspective: 'medium shot, eye level',
        storyTitle: FIXTURE_STORY_TITLE,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[illustration/compose-moment-ref-prompt] reserved=${report.reserved}, actual=${report.actual}`);
  });
});
