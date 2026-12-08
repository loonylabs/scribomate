/**
 * Live-LLM Integration Tests — Whiteboard /initiate routes
 *
 * Active routes (10):
 *   - adaptive-message, next-message, extract-dna, generate-seed,
 *     generate-wild-ideas (no DB pre-state needed — tested in their own
 *     happy-path block at the top)
 *   - extract-prompts, generate-blurb, generate-story-preview,
 *     analyze-story — need a sess_whiteboard row with conversation
 *     history. They share a single fixture-built session in `beforeAll`.
 *
 * Skipped (Phase 3 flow tests):
 *   - rename-entity — needs whiteboardStoryConfig + character entities,
 *     covered in flows.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';
import { adminClient, runInitiateLiveTest, TEST_MODEL } from '../_shared/initiate-route-helper';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  createSimpleLlmTestBook,
  deleteSimpleLlmTestBook,
  type SimpleLlmFixture,
} from '../_shared/test-fixture';

setupLiveLLMSuite('whiteboard');

const TEST_SESSION_ID = `integration-test-${Date.now()}`;
let fixtureBookId: string | null = null;

const FIXTURE_CONVERSATION = [
  {
    role: 'user',
    content:
      'Ich möchte eine Geschichte über ein mutiges Mädchen schreiben, das im verzauberten Wald einen sprechenden Fuchs trifft.',
    timestamp: new Date(Date.now() - 60_000).toISOString(),
  },
  {
    role: 'assistant',
    content:
      'Schöne Idee! Wie alt ist das Mädchen, und welches Geheimnis möchtet ihr im Wald aufdecken?',
    timestamp: new Date(Date.now() - 50_000).toISOString(),
  },
  {
    role: 'user',
    content:
      'Sie ist 6 Jahre alt und heißt Wanda. Der Fuchs zeigt ihr einen versteckten Pfad, der zu einem alten Baumhaus führt — dort sind Zeichnungen, die Wanda an ihren verstorbenen Großvater erinnern.',
    timestamp: new Date(Date.now() - 40_000).toISOString(),
  },
  {
    role: 'assistant',
    content:
      'Wundervoll. Wer hat das Baumhaus damals gebaut, und welche Botschaft entdeckt Wanda in den Zeichnungen?',
    timestamp: new Date(Date.now() - 30_000).toISOString(),
  },
  {
    role: 'user',
    content:
      'Ihr Großvater hat es gebaut, und in den Zeichnungen ist eine Karte zu einem geheimen Ort, an dem ihr Großvater glücklich war.',
    timestamp: new Date(Date.now() - 20_000).toISOString(),
  },
];

beforeAll(async () => {
  if (ctx.skipReason) return;
  const supabase = adminClient();

  const { data: book } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: `IntegrationTest Whiteboard ${Date.now()}`,
      book_data: { book: { bookType: 'childrens_book', language: 'de', targetAgeGroup: '7-8' } },
    })
    .select('id')
    .single();
  fixtureBookId = (book?.id as string) ?? null;

  await supabase.from('sess_whiteboard').insert({
    user_id: ctx.testUserId,
    book_id: fixtureBookId,
    session_id: TEST_SESSION_ID,
    current_phase: 'phase2',
    is_complete: false,
    session_data: {
      conversationHistory: FIXTURE_CONVERSATION,
      readinessScore: 75,
      smartOptions: [],
      decompositionTags: [],
      context: {},
      messagesSinceTopicSwitch: 0,
    },
  });
});

afterAll(async () => {
  if (ctx.skipReason) return;
  const supabase = adminClient();
  if (fixtureBookId) {
    await supabase.from('sess_whiteboard').delete().eq('book_id', fixtureBookId);
    await supabase.from('cnt_book_sections').delete().eq('book_id', fixtureBookId);
    await supabase.from('cnt_books').delete().eq('id', fixtureBookId);
  }
});

describe('whiteboard /initiate (live) — no-fixture (synthetic body)', () => {
  it('adaptive-message — happy path', async () => {
    if (!shouldRun('whiteboard/adaptive-message')) return;
    const mod = await import('@/app/api/whiteboard/adaptive-message/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/adaptive-message/initiate',
      body: {
        userMessage: 'Ich denke an eine Geschichte über einen kleinen Drachen.',
        conversationHistory: [],
        bookType: 'childrens_book',
        bookLanguage: 'de',
        showTopicSwitch: false,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/adaptive-message] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('adaptive-message — light mode skips smartOptions (AI-to-AI pipeline path)', async () => {
    // Mode-Flag regression guard: when mode='light' the route+UseCase must
    // (1) accept the field through the Zod schema, (2) build a system prompt
    // without the smartOptions slot-rules block, and (3) return smartOptions
    // as an empty array (the light JSON contract). This is the path used by
    // whiteboardStoryPhase. Implicitly covered by the pipelines.live test,
    // but asserted explicitly here so a regression on the route alone gets
    // caught at the cheapest possible level.
    if (!shouldRun('whiteboard/adaptive-message light')) return;
    const mod = await import('@/app/api/whiteboard/adaptive-message/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/adaptive-message/initiate',
      body: {
        userMessage: 'Ich denke an eine Geschichte über einen kleinen Drachen.',
        conversationHistory: [],
        bookType: 'childrens_book',
        bookLanguage: 'de',
        showTopicSwitch: false,
        mode: 'light',
        model: TEST_MODEL,
      },
      resultSchema: z.object({
        assistantMessage: z.string().min(1),
        smartOptions: z.array(z.string()).length(0),
        readinessScore: z.number().min(0).max(1),
      }),
    });
    console.log(`[whiteboard/adaptive-message light] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('next-message — happy path', async () => {
    if (!shouldRun('whiteboard/next-message')) return;
    const mod = await import('@/app/api/whiteboard/next-message/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/next-message/initiate',
      body: {
        conversationHistory: FIXTURE_CONVERSATION,
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/next-message] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('extract-dna — happy path', async () => {
    if (!shouldRun('whiteboard/extract-dna')) return;
    const mod = await import('@/app/api/whiteboard/extract-dna/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/extract-dna/initiate',
      body: {
        titles: [
          'Der mutige Drache',
          'Wanda und das verzauberte Baumhaus',
          'Geheimnis im magischen Wald',
        ],
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/extract-dna] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('generate-seed — happy path', async () => {
    if (!shouldRun('whiteboard/generate-seed')) return;
    const mod = await import('@/app/api/whiteboard/generate-seed/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/generate-seed/initiate',
      body: {
        tags: ['mut', 'wald', 'magisch', 'freundschaft'],
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/generate-seed] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('generate-wild-ideas — happy path', async () => {
    if (!shouldRun('whiteboard/generate-wild-ideas')) return;
    const mod = await import('@/app/api/whiteboard/generate-wild-ideas/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/generate-wild-ideas/initiate',
      body: {
        topic: 'Magische Wälder',
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/generate-wild-ideas] reserved=${report.reserved}, actual=${report.actual}`);
  });
});

describe('whiteboard /initiate (live) — session-fixture-based', () => {
  it('extract-prompts — happy path', async () => {
    if (!shouldRun('whiteboard/extract-prompts')) return;
    const mod = await import('@/app/api/whiteboard/extract-prompts/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/extract-prompts/initiate',
      body: {
        scribomateBookData: { bookId: fixtureBookId! },
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/extract-prompts] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('generate-blurb — happy path', async () => {
    if (!shouldRun('whiteboard/generate-blurb')) return;
    const mod = await import('@/app/api/whiteboard/generate-blurb/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/generate-blurb/initiate',
      body: {
        sessionId: TEST_SESSION_ID,
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/generate-blurb] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('generate-story-preview — happy path', async () => {
    if (!shouldRun('whiteboard/generate-story-preview')) return;
    const mod = await import('@/app/api/whiteboard/generate-story-preview/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/generate-story-preview/initiate',
      body: {
        sessionId: TEST_SESSION_ID,
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/generate-story-preview] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('analyze-story — happy path', async () => {
    if (!shouldRun('whiteboard/analyze-story')) return;
    const mod = await import('@/app/api/whiteboard/analyze-story/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/analyze-story/initiate',
      body: {
        sessionId: TEST_SESSION_ID,
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[whiteboard/analyze-story] reserved=${report.reserved}, actual=${report.actual}`);
  });

});

describe('whiteboard /initiate (live) — rename-entity', () => {
  // rename-entity needs a separate fixture: book_data.book.whiteboardStoryConfig
  // with a concept (so loadBookSnapshot finds it) + cnt_book_sections with
  // prose-fields containing the oldName so applyRename has work to do.
  let renameFixture: SimpleLlmFixture;

  beforeAll(async () => {
    if (ctx.skipReason) return;
    renameFixture = await createSimpleLlmTestBook({
      withWhiteboardConcept: true,
      withCharacterEntities: true,
    });
  });

  afterAll(async () => {
    if (ctx.skipReason || !renameFixture) return;
    await deleteSimpleLlmTestBook(renameFixture);
  });

  it('rename-entity — bookTitle rename (deterministic, no LLM call needed)', async () => {
    if (!shouldRun('whiteboard/rename-entity bookTitle')) return;
    // Renaming the bookTitle is name-only — no prose fields collected, so
    // the LLM call gets short-circuited (zero credits, refunded reservation).
    // We still go through the full /initiate → orchestrator → domainPersistence
    // path and assert the title was rewritten in cnt_books + book_data.
    const mod = await import('@/app/api/whiteboard/rename-entity/initiate/route');
    const { POST } = mod;
    const { NextRequest } = await import('next/server');
    const req = new NextRequest('http://localhost/api/whiteboard/rename-entity/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        bookId: renameFixture.bookId,
        entityType: 'bookTitle',
        oldName: 'Wanda und der sprechende Fuchs',
        newName: 'Wanda und der weise Fuchs',
        bookLanguage: 'de',
        model: TEST_MODEL,
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; jobId: string };
    expect(body.success).toBe(true);

    const { waitForLLMJobCompletion } = await import('@/../tests/helpers/jobWait');
    const jobRow = await waitForLLMJobCompletion(body.jobId, { timeoutMs: 60_000 });
    expect(
      jobRow.status,
      `job ${jobRow.id} should be completed (error=${jobRow.error_message ?? 'null'})`,
    ).toBe('completed');

    // Verify cnt_books.title was rewritten by the rename_whiteboard_entity RPC.
    const supabase = adminClient();
    const { data: book } = await supabase
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', renameFixture.bookId)
      .single();
    expect((book as { title: string }).title).toBe('Wanda und der weise Fuchs');
    console.log(`[whiteboard/rename-entity bookTitle] retitled, jobId=${body.jobId}`);
  });

  it('rename-entity — mainCharacter rename (real LLM rewrite of prose fields)', async () => {
    if (!shouldRun('whiteboard/rename-entity mainCharacter')) return;
    // Renaming the mainCharacter triggers prose-collection (concept.premise,
    // mainCharacter.description, section outline + draft content). The
    // orchestrator runs the LLM on the bundle to produce consistent
    // German-inflected rewrites. This is the actual LLM-driven happy path.
    //
    // The fixture seeded cnt_book_sections with FIXTURE_DRAFT_CONTENT
    // ("Wanda stand am Rand…"), so the rename has substantial prose to
    // rewrite — credits_actual will be non-zero.
    const mod = await import('@/app/api/whiteboard/rename-entity/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/rename-entity/initiate',
      body: {
        bookId: renameFixture.bookId,
        entityType: 'mainCharacter',
        oldName: 'Wanda',
        newName: 'Mira',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
      // The bundled prose-rewrite LLM call can take 30-60s on the lite model.
      timeoutMs: 120_000,
    });
    console.log(
      `[whiteboard/rename-entity mainCharacter] reserved=${report.reserved}, actual=${report.actual}`,
    );
    expect(report.actual).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// bookId propagation — guards a past bug where bill_usage_logs.book_id
// went null because routes that received bookId nested in
// scribomateBookData lost it (Zod stripped the field before extractBookId saw it).
//
// Each test calls the same route (`extract-dna`) with the bookId in a
// different shape. runInitiateLiveTest's side-effect assertion verifies
// sys_jobs_llm.book_id and bill_usage_logs.book_id end up as fixtureBookId.
// ---------------------------------------------------------------------------

describe('whiteboard /initiate (live) — bookId propagation (regression)', () => {
  it('extract-dna — bookId top-level — canonical path', async () => {
    if (!shouldRun('whiteboard/extract-dna bookId top-level')) return;
    if (!fixtureBookId) throw new Error('fixtureBookId not seeded by beforeAll');
    const mod = await import('@/app/api/whiteboard/extract-dna/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/extract-dna/initiate',
      body: {
        titles: ['Der mutige Drache', 'Wanda und das verzauberte Baumhaus'],
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
        bookId: fixtureBookId,
      },
      resultSchema: z.object({}).passthrough(),
    });
    expect(report.jobRow.book_id).toBe(fixtureBookId);
    console.log(`[bookid/extract-dna top-level] book_id=${report.jobRow.book_id}`);
  });

  it('extract-dna — bookId nested in scribomateBookData — defense-in-depth', async () => {
    if (!shouldRun('whiteboard/extract-dna bookId nested')) return;
    if (!fixtureBookId) throw new Error('fixtureBookId not seeded by beforeAll');
    // This is the EXACT bug-class-3 reproducer: nested form, no top-level.
    // Pre-fix: Zod stripped scribomateBookData (it was not declared in
    // whiteboardBaseSchema), prompt_input.bookId was undefined, sys_jobs_llm.book_id
    // ended up null. Post-fix: schema accepts the nested object, extractBookId
    // recovers bookId from it.
    const mod = await import('@/app/api/whiteboard/extract-dna/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/whiteboard/extract-dna/initiate',
      body: {
        titles: ['Der mutige Drache', 'Geheimnis im magischen Wald'],
        bookType: 'childrens_book',
        bookLanguage: 'de',
        model: TEST_MODEL,
        scribomateBookData: { bookId: fixtureBookId },
      },
      resultSchema: z.object({}).passthrough(),
    });
    expect(report.jobRow.book_id).toBe(fixtureBookId);
    console.log(`[bookid/extract-dna nested] book_id=${report.jobRow.book_id}`);
  });

  // Note: "both top-level and nested → top-level wins" is asserted in the
  // helper unit test (tests/unit/jobs/extractBookId.test.ts). We don't repeat
  // it as a live test because forging a "stale nested" UUID would trigger a
  // foreign-key violation on sys_jobs_llm.book_id (the bug-class-3 reproducer
  // above is enough to prove the live-pipeline behavior).
});

// ---------------------------------------------------------------------------
// Concept + Section UseCase pipeline (Phase A — Concept-Anreicherung)
//
// The whiteboardStoryPhase / whiteboardSectionWritingPhase are pipeline phases
// (no /initiate endpoint), so we invoke the UseCases directly with a real
// LLM call to verify that the new required fields actually round-trip through
// the prompt → LLM → parser → validator chain.
// ---------------------------------------------------------------------------

describe('whiteboard concept+section pipeline (live, Phase A)', () => {
  it('generates a concept with all Phase-A fields populated, then a section', async () => {
    if (!shouldRun('whiteboard/concept-and-section-pipeline')) return;
    if (ctx.skipReason) return;

    const { generateWhiteboardStoryConceptUseCase } = await import(
      '@/usecases/ai-usecases/whiteboard/generate-story-concept.usecase'
    );
    const { generateWhiteboardStorySectionUseCase } = await import(
      '@/usecases/ai-usecases/whiteboard/generate-story-section.usecase'
    );

    // ---- 1) Concept generation ----
    const conceptResult = await generateWhiteboardStoryConceptUseCase.execute({
      prompt: {
        conversationHistory: FIXTURE_CONVERSATION as never,
        sectionCount: 3,
        bookType: 'childrens_book',
        targetAgeGroup: '7-8',
      },
      bookLanguage: 'de',
      model: TEST_MODEL,
    });

    const concept = conceptResult.concept;

    // Phase-A required field assertions — fail loud when LLM drops a field
    expect(concept.title).toBeTruthy();
    expect(concept.genre?.name).toBeTruthy();
    expect(concept.genre?.description).toBeTruthy();
    expect(concept.plot?.premise).toBeTruthy();
    expect(Array.isArray(concept.plot?.keyMoments)).toBe(true);
    expect(concept.plot.keyMoments.length).toBeGreaterThanOrEqual(3);

    expect(concept.narrativeStyle?.tone).toBeTruthy();
    expect(concept.narrativeStyle?.perspective).toBeTruthy();
    expect(concept.narrativeStyle?.narrativeTechnique).toBeTruthy();
    expect(concept.narrativeStyle?.temporalStructure).toBeTruthy();
    expect(concept.narrativeStyle?.tense).toBeTruthy();
    expect(concept.narrativeStyle?.linguisticStyle).toBeTruthy();
    expect(concept.narrativeStyle?.sentenceComplexity).toBeTruthy();

    expect(concept.writingGuidance?.descriptionDensity).toBeTruthy();
    expect(concept.writingGuidance?.avoidances).toBeTruthy();

    expect(concept.mainCharacter?.name).toBeTruthy();
    expect(concept.mainCharacter?.speakingStyle).toBeTruthy();

    // supportingCharacters can be empty for a solo-protagonist story, but if
    // there are any, every entry must carry the new required fields.
    for (const sc of concept.supportingCharacters ?? []) {
      expect(sc.name).toBeTruthy();
      expect(sc.role).toBeTruthy();
      expect(sc.description).toBeTruthy();
      expect(Array.isArray(sc.traits)).toBe(true);
      expect(sc.speakingStyle).toBeTruthy();
    }

    expect(concept.sections).toHaveLength(3);

    console.log(
      `[whiteboard/concept-pipeline] genre="${concept.genre.name}", ` +
        `keyMoments=${concept.plot.keyMoments.length}, ` +
        `perspective="${concept.narrativeStyle.perspective}"`,
    );

    // ---- 2) Section generation using the just-generated concept ----
    // Build CharacterDetail[] from the LLM-returned concept (concept still carries
    // mainCharacter/supportingCharacters from the generation step — they are only
    // stripped when persisted to book_data).
    const characters: CharacterDetail[] = [
      ...(concept.mainCharacter ? [{
        name: concept.mainCharacter.name,
        description: concept.mainCharacter.description,
        traits: concept.mainCharacter.traits ?? [],
        speakingStyle: concept.mainCharacter.speakingStyle,
        isProtagonist: true as const,
        role: 'protagonist',
      }] : []),
      ...(concept.supportingCharacters ?? []).map((sc) => ({
        name: sc.name,
        description: sc.description,
        traits: sc.traits ?? [],
        speakingStyle: sc.speakingStyle,
        role: sc.role,
        isProtagonist: false as const,
      })),
    ];

    const sectionResult = await generateWhiteboardStorySectionUseCase.execute({
      prompt: {
        concept,
        characters,
        sectionIndex: 0,
        previousSections: [],
        bookType: 'childrens_book',
        sectionDensity: 'compact',
        targetAgeGroup: '7-8',
      },
      bookLanguage: 'de',
      model: TEST_MODEL,
    });

    expect(sectionResult.section.content).toBeTruthy();
    expect(sectionResult.section.wordCount).toBeGreaterThan(0);
    expect(sectionResult.section.title).toBe(concept.sections[0].title);

    // Phase-A prompt-injection assertions: prove the new concept fields actually
    // land in the section prompt — guards against silent prompt-builder regressions
    // (the section would still generate fine if the new blocks were missing).
    const prompt = sectionResult.usedPrompt ?? '';
    expect(prompt).toContain('## Erzählstil');
    expect(prompt).toContain('## Schreibrichtlinien');
    expect(prompt).toContain('## Pflicht-Handlungselemente');
    expect(prompt).toContain(`**Genre:** ${concept.genre.name}`);
    expect(prompt).toContain(concept.narrativeStyle.perspective);
    expect(prompt).toContain(concept.narrativeStyle.tense);
    expect(prompt).toContain(concept.writingGuidance.avoidances);
    expect(prompt).toContain(`Sprechstil: ${concept.mainCharacter!.speakingStyle}`);
    // every keyMoment must appear verbatim in the prompt's required-elements list
    for (const moment of concept.plot.keyMoments) {
      expect(prompt).toContain(moment);
    }
    // every supporting char (if any) must surface description + speakingStyle
    for (const sc of concept.supportingCharacters ?? []) {
      expect(prompt).toContain(sc.description);
      expect(prompt).toContain(`Sprechstil: ${sc.speakingStyle}`);
    }

    console.log(
      `[whiteboard/section-pipeline] wordCount=${sectionResult.section.wordCount}, ` +
        `title="${sectionResult.section.title}", ` +
        `promptLength=${prompt.length}`,
    );
  });
});
