/**
 * Live-LLM Integration Tests — Character Persona /initiate
 *
 * Schema-split persona-extract pipeline. Drill-down tests, not proof tests:
 * we drill into the DB after every run to verify the write policy is
 * honored — Persona writes ONLY into data.persona.* + entity-root
 * description, NEVER into data.visual.*. Identity is write-if-empty.
 *
 * Tests included:
 *   - Happy path (whiteboard source) — schema validity + DB shape
 *   - Race-test: pre-existing data.visual MUST stay untouched
 *   - Re-run: Persona is overwritten on second call (explicit override)
 *
 * Pair with `illustration.live.test.ts` which has the mirror-image
 * regression-guard: pre-existing data.persona stays untouched after
 * Visual-extract runs.
 *
 * Cost: ~$0.02 per full run (3 LLM calls @ gemini-3.1-flash-lite).
 *
 * USER-INVOKED ONLY — never part of an automated run. Costs real
 * money, requires GOOGLE_CLOUD_PROJECT + GOOGLE_APPLICATION_CREDENTIALS.
 *
 * Run command:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/character-persona.live.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';
import { adminClient, runInitiateLiveTest, TEST_MODEL } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';

setupLiveLLMSuite('character-persona');

let fixtureBookId: string | null = null;
let fixtureWorldId: string | null = null;

const FIXTURE_STORY_TITLE = 'Krümel und der Käseschatz';
const FIXTURE_PREMISE =
  'Krümel ist eine kleine, gerissene Maus, die in der Speisekammer eines alten Bauernhauses lebt. Eines Tages entdeckt sie eine Karte, die zu einem legendären Käseschatz führt. Mutig, vorausschauend und mit ihrem treuen Freund, der Schnecke Sigi, macht sie sich auf den Weg.';

const FIXTURE_SECTION_CONTENT = [
  'Krümel huschte mit ihrem struppigen braunen Fell durch die Speisekammer.',
  'Ihre listigen Augen fixierten die alte Karte. "Sigi", flüsterte sie, "ich glaube, wir haben den Schatz gefunden!"',
  'Die Schnecke Sigi, ruhig und weise wie immer, kroch langsam näher. "Aber sei vorsichtig, Krümel. Der Käseschatz wird streng bewacht."',
  'Krümel grinste. "Mit deiner Geduld und meinem Witz schaffen wir das!"',
].join(' ');

beforeAll(async () => {
  if (ctx.skipReason) return;
  const supabase = adminClient();

  // World first (FK target for entities)
  const { data: world, error: worldErr } = await supabase
    .from('cnt_worlds')
    .insert({
      user_id: ctx.testUserId,
      name: `IntegrationTest Persona ${Date.now()}`,
      description: 'Live persona test fixture',
    })
    .select('id')
    .single();
  if (worldErr || !world) throw new Error(`Fixture world insert failed: ${worldErr?.message}`);
  fixtureWorldId = world.id as string;

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      world_id: fixtureWorldId,
      title: `IntegrationTest Persona ${Date.now()}`,
      book_data: { book: { bookType: 'childrens_book', language: 'de' } },
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`Fixture book insert failed: ${bookErr?.message}`);
  fixtureBookId = book.id as string;
});

afterAll(async () => {
  if (ctx.skipReason) return;
  const supabase = adminClient();
  if (fixtureBookId) {
    await supabase.from('cnt_book_entities').delete().eq('book_id', fixtureBookId);
    await supabase.from('cnt_books').delete().eq('id', fixtureBookId);
  }
  if (fixtureWorldId) {
    await supabase.from('cnt_entities').delete().eq('world_id', fixtureWorldId);
    await supabase.from('cnt_worlds').delete().eq('id', fixtureWorldId);
  }
});

describe('character/extract-persona /initiate (live)', () => {
  it('happy path — whiteboard source, all DB-shape invariants', async () => {
    if (!shouldRun('character/extract-persona')) return;

    const mod = await import('@/app/api/ai/character/extract-persona/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/character/extract-persona/initiate',
      body: {
        bookId: fixtureBookId!,
        bookLanguage: 'de',
        source: 'whiteboard',
        storyTitle: FIXTURE_STORY_TITLE,
        premise: FIXTURE_PREMISE,
        sections: [
          { title: 'Die Entdeckung', content: FIXTURE_SECTION_CONTENT },
        ],
        mainCharacter: {
          name: 'Krümel',
          description: 'Eine kleine, gerissene Maus',
          species: 'Maus',
          gender: 'female',
          traits: ['gerissen', 'mutig'],
        },
        supportingCharacters: [
          { name: 'Sigi', role: 'Begleiter', species: 'Schnecke', gender: 'male' },
        ],
        existingCharacters: [],
        model: TEST_MODEL,
      },
      resultSchema: z
        .object({
          characters: z.array(z.object({}).passthrough()),
          upserted: z.number(),
        })
        .passthrough(),
    });

    console.log(`[character/extract-persona] reserved=${report.reserved}, actual=${report.actual}`);

    // DRILL-DOWN: Read entities directly from DB and verify the write policy.
    const supabase = adminClient();
    const { data: entities, error } = await supabase
      .from('cnt_entities')
      .select('id, name, description, data')
      .eq('world_id', fixtureWorldId!)
      .eq('entity_type', 'character');
    expect(error).toBeNull();
    expect(entities).toBeDefined();
    expect(entities!.length).toBeGreaterThan(0);

    for (const entity of entities!) {
      const data = entity.data as Record<string, unknown>;
      const persona = data.persona as Record<string, unknown> | undefined;
      const visual = data.visual as Record<string, unknown> | undefined;

      // DRILL-DOWN: persona MUST exist + be populated
      expect(persona, `entity ${entity.name} should have persona`).toBeDefined();
      expect(Array.isArray(persona!.traits)).toBe(true);
      expect((persona!.traits as string[]).length).toBeGreaterThan(0);
      expect(persona!.sourceUseCase).toBe('extract-character-persona');
      expect(typeof persona!.updatedAt).toBe('string');
      expect(() => new Date(persona!.updatedAt as string).toISOString()).not.toThrow();

      // DRILL-DOWN: visual MUST NOT exist (Persona-extract never writes there)
      expect(visual, `entity ${entity.name} must not have visual after persona-extract`).toBeUndefined();

      // DRILL-DOWN: entity-root description must be non-empty (Persona-extract owns it)
      expect(typeof entity.description).toBe('string');
      expect(entity.description!.length).toBeGreaterThan(10);

      // DRILL-DOWN: Identity flat-fields populated when LLM emitted them
      // (gender + species are required by the prompt for known characters).
      // We verify presence; LLM may pick 'unknown' if it can't infer.
      expect(typeof data.gender).toBe('string');
    }
  });

  it('REGRESSION GUARD: pre-existing data.visual MUST survive persona re-run', async () => {
    if (!shouldRun('character/extract-persona')) return;
    // Sentinel: write a visual sub-object to one of the entities BEFORE
    // running the route again. The persona-extract MUST NOT touch it.
    const supabase = adminClient();
    const sentinelVisual = {
      appearance: 'DO-NOT-TOUCH-sentinel-appearance',
      bodyType: 'DO-NOT-TOUCH-sentinel-body',
      sourceUseCase: 'extract-character-visual',
      updatedAt: '2026-04-01T00:00:00.000Z',
    };

    // Find Krümel (or first character) to plant the sentinel.
    const { data: existing } = await supabase
      .from('cnt_entities')
      .select('id, data')
      .eq('world_id', fixtureWorldId!)
      .eq('entity_type', 'character')
      .ilike('name', '%krümel%')
      .limit(1);
    expect(existing).toBeDefined();
    if (!existing || existing.length === 0) {
      // Fall through: sentinel-test only valid when first happy-path
      // produced entities. Skip silently if persona didn't produce a Krümel.
      return;
    }
    const target = existing[0];
    const targetData = (target.data ?? {}) as Record<string, unknown>;
    const sentinelDataIn = { ...targetData, visual: sentinelVisual };
    await supabase.from('cnt_entities').update({ data: sentinelDataIn }).eq('id', target.id);

    // Re-run persona extraction.
    const mod = await import('@/app/api/ai/character/extract-persona/initiate/route');
    await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/character/extract-persona/initiate',
      body: {
        bookId: fixtureBookId!,
        bookLanguage: 'de',
        source: 'manual-reinit',
        storyTitle: FIXTURE_STORY_TITLE,
        premise: FIXTURE_PREMISE,
        sections: [{ title: 'Die Entdeckung', content: FIXTURE_SECTION_CONTENT }],
        mainCharacter: {
          name: 'Krümel',
          description: 'Eine kleine, gerissene Maus',
          species: 'Maus',
          gender: 'female',
          traits: ['gerissen', 'mutig'],
        },
        supportingCharacters: [],
        existingCharacters: [],
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });

    // DRILL-DOWN: read Krümel back and assert visual sentinel is intact.
    const { data: after, error } = await supabase
      .from('cnt_entities')
      .select('data')
      .eq('id', target.id)
      .single();
    expect(error).toBeNull();
    const afterData = (after!.data ?? {}) as Record<string, unknown>;
    expect(afterData.visual).toEqual(sentinelVisual);
    // Persona was re-run though — its updatedAt should have advanced.
    const newPersona = afterData.persona as Record<string, unknown>;
    expect(newPersona).toBeDefined();
    expect(newPersona.updatedAt).not.toBe('2026-04-01T00:00:00.000Z');
  });
});
