/**
 * Eval helper — generates REAL Mira builder start prompts (derivedPitch) for the
 * kids segments, exactly via the production function `buildBuilderSeed`. Replaces the
 * earlier hand-written stand-in seeds so the brainstorm eval run measures the
 * real Mira flow (card combos from the curated `pitches.json`).
 *
 * No LLM. Guard: only with MAKE_MIRA_SEEDS=1 (prevents accidental overwriting
 * during a normal suite run). Usage:
 *   MAKE_MIRA_SEEDS=1 npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/eval-make-mira-seeds.test.ts
 */
import { describe, it, expect } from 'vitest';
import { promises as fs } from 'fs';
import path from 'path';
import { buildBuilderSeed } from '@/lib/services/miraCards/buildSeed';
import type { MiraSeed } from '@/lib/api/schemas/miraCards.schemas';

const RUN = process.env.MAKE_MIRA_SEEDS === '1';

// Card combos = real `requires` triples from pitches.json (present in cards.json).
// childAge representative per segment; childName = neutral placeholder (not a hero/prompt name).
const SEGMENTS: Record<string, { childAge: number; seeds: { id: string; heroId: string; settingId: string; conflictId: string; theme: string }[] }> = {
  'kids-young': {
    childAge: 4,
    seeds: [
      { id: 'pim-library-forgotten', heroId: 'hero-firefly-pim', settingId: 'setting-library-under-hill', conflictId: 'conflict-forgotten-name', theme: 'Erinnerung & Identität' },
      { id: 'greta-lantern-winter', heroId: 'hero-baker-greta', settingId: 'setting-lantern-workshop', conflictId: 'conflict-cold-winter-day', theme: 'Wärme & Fürsorge' },
      { id: 'lina-dragon-laugh', heroId: 'hero-dragon-borian', settingId: 'setting-echo-wood', conflictId: 'conflict-lost-laugh', theme: 'Mut & Freude' },
    ],
  },
  'kids-mid': {
    childAge: 7,
    seeds: [
      { id: 'mortimer-frost-storm', heroId: 'hero-mole-mortimer', settingId: 'setting-frost-river', conflictId: 'conflict-storm-at-door', theme: 'Mut in der Gefahr' },
      { id: 'filu-echo-wood-path', heroId: 'hero-fox-filu', settingId: 'setting-echo-wood', conflictId: 'conflict-lost-path', theme: 'Orientierung & Vertrauen' },
      { id: 'hoorn-library-name', heroId: 'hero-owl-hoorn', settingId: 'setting-library-under-hill', conflictId: 'conflict-forgotten-name', theme: 'Wissen & Identität' },
    ],
  },
  'kids-older': {
    childAge: 12,
    seeds: [
      { id: 'mara-mirror-shadow', heroId: 'hero-astronaut-mara', settingId: 'setting-mirror-lake', conflictId: 'conflict-false-shadow', theme: 'Selbstbild & Wahrheit' },
      { id: 'nuru-singing-gorge-laugh', heroId: 'hero-snow-leopard-nuru', settingId: 'setting-singing-gorge', conflictId: 'conflict-lost-laugh', theme: 'Freude wiederfinden' },
      { id: 'eldra-library-song', heroId: 'hero-storyteller-eldra', settingId: 'setting-library-under-hill', conflictId: 'conflict-forgotten-song', theme: 'Geschichten & Erinnerung' },
    ],
  },
};

describe.skipIf(!RUN)('Generate real Mira builder seeds for kids segments', () => {
  it('writes derivedPitch seeds via buildBuilderSeed', async () => {
    for (const [segment, cfg] of Object.entries(SEGMENTS)) {
      const seeds = cfg.seeds.map((c) => {
        const seed: MiraSeed = {
          mode: 'builder',
          childName: 'Wiebke',
          childAge: cfg.childAge,
          bookLanguage: 'de',
          builder: { heroId: c.heroId, settingId: c.settingId, conflictId: c.conflictId },
        };
        const prompt = buildBuilderSeed({ seed, injectedCardId: null });
        expect(prompt.length).toBeGreaterThan(80); // sanity: real text produced
        return { id: c.id, prompt, theme: c.theme };
      });
      const file = path.join(process.cwd(), 'eval', 'seeds', `${segment}.json`);
      await fs.writeFile(file, JSON.stringify({ seeds }, null, 2) + '\n', 'utf8');
      console.log(`✓ ${segment}: ${seeds.length} Builder-Seeds → ${file}`);
    }
  });
});
