/**
 * Live-LLM Integration — DiscoverSectionMomentUseCase × buildDiscoveredMoment
 *
 * The seam between the use-case (raw LLM parse) and the canonical
 * `SectionMoment` shape that lands in `book_data.illustration.sections[]
 * .moments[]`. Both call-sites — the manual `/discover-section-moment`
 * route and the Lite Pipeline orchestrator — funnel through the same
 * `buildDiscoveredMoment` helper, so a regression here would be felt by
 * BOTH paths simultaneously.
 *
 * The pre-existing `illustration.live.test.ts:332` test asserts only
 * `z.object({}).passthrough()` against the route's result_data — that's a
 * smoke check, not a structural one. It would pass even if the helper
 * silently dropped `cameraPerspective` again. This file exists to close
 * that gap with field-level assertions on a real Gemini response.
 *
 * Skips when INTEGRATION_TEST_LLM != 'true' or Vertex env is missing.
 * Run: `npm run test:integration:llm` (Linux/macOS) or
 *      `INTEGRATION_TEST_LLM=true npx vitest run --config vitest.integration-llm.config.ts tests/integration/llm-routes/helpers/section-moment-domain.live.test.ts`
 */

// Side-effect import: wires the local Supabase env vars + default auth mock
// before the use-case module loads (`ModelConfigService` reads `cfg_models`
// at call time, so the connection must point at the local Docker DB).
import '../_shared/test-fixture';

import { describe, it, expect, vi } from 'vitest';
import {
  TEST_MODEL,
  TEST_PROVIDER,
  shouldRunLiveLLMTests,
} from '../../../integration/helpers/live-llm-test-helper';
import { discoverSectionMomentUseCase } from '@/usecases/ai-usecases/illustration/DiscoverSectionMomentUseCase';
import { buildDiscoveredMoment } from '@/lib/services/illustration/sectionMomentDomain';

// Live LLM calls take 5-90s.
vi.setConfig({ testTimeout: 120_000 });

const SECTION = {
  title: 'Im verzauberten Wald',
  content: [
    'Wanda, ein sechsjähriges Mädchen mit roten Zöpfen und einem roten Mantel, stand am Rand des verzauberten Waldes.',
    'Die Sonne fiel in goldenen Streifen durch die alten Eichen, und die Luft roch nach Moos und wildem Thymian.',
    'Plötzlich raschelte es im Unterholz. Ein Fuchs mit feuerrotem Fell und grünen Augen trat zwischen die Farne.',
    '"Hab keine Angst", sagte der Fuchs mit ruhiger Stimme. "Ich heiße Findus, und ich kenne den Weg zum verborgenen Baumhaus deines Großvaters."',
    'Wanda kniete sich hin, das Herz klopfte ihr bis zum Hals.',
  ].join(' '),
};

const CHARACTERS = [
  { id: 'overlay-uuid-wanda', name: 'Wanda' },
  { id: 'overlay-uuid-findus', name: 'Findus' },
];

describe('DiscoverSectionMomentUseCase × buildDiscoveredMoment (live LLM)', () => {
  it('preserves every metadata field from real Gemini output through the helper', async () => {
    if (!shouldRunLiveLLMTests()) {
      console.log('SKIP: INTEGRATION_TEST_LLM != true or Vertex env missing');
      return;
    }

    const rawResult = await discoverSectionMomentUseCase.execute({
      prompt: {
        section: SECTION,
        existingMoments: [],
        existingLocations: [],
        characters: CHARACTERS,
        storyTitle: 'Wanda und der sprechende Fuchs',
        previousSections: [],
        sectionIndex: 0,
      },
      bookLanguage: 'de',
      model: TEST_MODEL,
      provider: TEST_PROVIDER,
    });

    // ---- Pre-flight: the LLM produced something parseable. -----------
    expect(rawResult.moment).not.toBeNull();
    if (!rawResult.moment) return;

    const raw = rawResult.moment;
    console.log('[live] raw use-case fields present:', {
      title: !!raw.title,
      description: !!raw.description,
      mood: !!raw.mood,
      characterIds: raw.characterIds?.length ?? 0,
      visualElements: raw.visualElements?.length ?? 0,
      cameraPerspective: raw.cameraPerspective ?? '(none)',
      sceneElements: raw.sceneElements?.length ?? 0,
      anchorContext: !!raw.anchorContext,
      sceneLocation: raw.sceneLocation?.id ?? '(none)',
    });

    // ---- Helper invocation. ------------------------------------------
    const { moment, location } = buildDiscoveredMoment(rawResult);
    expect(moment).not.toBeNull();
    if (!moment) return;

    // ---- Invariants the helper MUST stamp regardless of LLM output. --
    expect(moment.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(moment.source).toBe('ai');
    expect(moment.aspectRatio).toBe('16:9');

    // ---- Symmetry: every populated raw field MUST land on the moment.
    // This is the regression guard. If the helper silently drops a field
    // again (the original Lite-pipeline drift), one of these fails.
    expect(moment.title).toBe(raw.title);
    expect(moment.description).toBe(raw.description);
    expect(moment.mood).toBe(raw.mood);
    expect(moment.characterIds).toEqual(raw.characterIds);
    expect(moment.visualElements).toEqual(raw.visualElements);

    if (raw.cameraPerspective) {
      expect(moment.cameraPerspective).toBe(raw.cameraPerspective);
    }
    if (raw.sceneElements && raw.sceneElements.length > 0) {
      expect(moment.sceneElements).toEqual(raw.sceneElements);
    }
    if (raw.anchorContext) {
      expect(moment.anchorContext).toEqual(raw.anchorContext);
    }

    // ---- sceneLocation → sceneLocationId normalization. --------------
    if (raw.sceneLocation?.id) {
      expect(moment.sceneLocationId).toBe(raw.sceneLocation.id);
      expect(location).toEqual(raw.sceneLocation);
    } else {
      expect(moment.sceneLocationId).toBeUndefined();
      expect(location).toBeUndefined();
    }

    // ---- characterIds quality (the lite-pipeline UI bug). ------------
    // Either the LLM returned the overlay-id we passed in (canonical)
    // or it returned the character name (the prompt allows both). Both
    // are resolvable by the frontend's character-resolution map. This
    // assertion guards against the LLM emitting random UUIDs that
    // don't appear in the roster — which would silently break badges
    // in the UI again.
    const rosterIds = new Set(CHARACTERS.map((c) => c.id));
    const rosterNames = new Set(CHARACTERS.map((c) => c.name.toLowerCase()));
    for (const id of moment.characterIds ?? []) {
      const matchesRoster = rosterIds.has(id) || rosterNames.has(id.toLowerCase());
      expect(matchesRoster, `characterId "${id}" not in roster (ids or names)`).toBe(true);
    }
  });
});
