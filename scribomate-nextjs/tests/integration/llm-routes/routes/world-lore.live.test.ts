/**
 * Live-LLM Integration Tests — World-Lore /initiate routes (Phase 2)
 *
 *   - world-lore/validate          (validates draft against existing lore)
 *   - world-lore/extract-facts     (extracts facts from section content)
 *
 * Both routes are pure LLM calls — no DB pre-state required other than the
 * standard quota seeding.
 *
 * Run:
 *   npm run test:integration:llm -- tests/integration/llm-routes/routes/world-lore.live.test.ts
 */

import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import { TEST_MODEL, runInitiateLiveTest } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';

setupLiveLLMSuite('world-lore');

const minimalWorldLore = {
  premise: 'Eine magische Welt, in der Schatten lebendig werden, wenn der Mond aufgeht.',
  rules: [
    {
      id: 'r1',
      rule: 'Schatten können nur bei Mondlicht tanzen.',
      category: 'magic' as const,
      immutable: true,
    },
  ],
  places: [
    {
      id: 'p1',
      name: 'Rasmus’ Kinderzimmer',
      description: 'Ein gemütliches Zimmer mit blauen Vorhängen.',
    },
  ],
  facts: [],
};

const draftContent = `Rasmus lag im Bett und beobachtete, wie der Mond hinter den Wolken hervorkam. Plötzlich zuckte sein Schatten an der Wand und begann zu tanzen. "Hallo Rasmus", flüsterte der Schatten. Rasmus erschrak, dann musste er kichern. Er kletterte aus dem Bett und der Schatten folgte ihm überallhin. Gemeinsam zogen sie durch das Kinderzimmer, vorbei an den blauen Vorhängen.`;

describe('world-lore /initiate (live)', () => {
  it('world-lore/validate — happy path', async () => {
    if (!shouldRun('world-lore/validate')) return;
    const mod = await import('@/app/api/ai/world-lore/validate/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/world-lore/validate/initiate',
      body: {
        worldLore: minimalWorldLore,
        draftContent,
        sectionContext: { title: 'Wer tanzt da auf der Wand?', episodeNumber: 1 },
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[world-lore/validate] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('world-lore/extract-facts — happy path', async () => {
    if (!shouldRun('world-lore/extract-facts')) return;
    const mod = await import('@/app/api/ai/world-lore/extract-facts/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/world-lore/extract-facts/initiate',
      body: {
        worldLore: minimalWorldLore,
        sectionContent: draftContent,
        sectionContext: { title: 'Wer tanzt da auf der Wand?', episodeNumber: 1 },
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[world-lore/extract-facts] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });
});
