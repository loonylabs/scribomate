/**
 * build-interactables prompt — internal-consistency tests.
 *
 * Guards against the 2026-05-19 regression where the rendered prompt named
 * two different chain-tier floors at the same time:
 *
 *   Line 359: "≥ 9 chain-Interactables insgesamt"               ← targets.minChainHotspots
 *   Line 366: "Verifiziere: 2 × 8 Locations = mindestens 16"   ← per-location ceiling
 *
 * The LLM saw both "9" and "16" and produced 10, just clearing the 9-floor
 * while undercutting the per-location accounting. Validator floor was 16 →
 * pipeline reject.
 *
 * Root cause: the per-location floor `ceil(minChainHotspots / locations)`
 * × locations can EXCEED `minChainHotspots` itself when there's rounding
 * (e.g. 9 / 8 = 1.125 → ceil=2 → 2×8=16). The prompt must surface ONE
 * effective floor — the higher of the two — everywhere it cites a count.
 */
import { describe, it, expect } from 'vitest';
import { buildInteractablesPrompt } from '@/usecases/ai-usecases/adventure/build-interactables.usecase';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import type {
  BuildBeatsOutput,
  BuildWorldOutput,
  BuildItemsOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type { AdventureHook } from '@/shared/types/adventure.types';

// ============================================================================
// Minimal inputs — only what the prompt structurally needs
// ============================================================================

function mkHook(): AdventureHook {
  // Cast through unknown — the prompt only reads `adventureGenre`, so we
  // don't need to construct the full hook shape (which has 10+ required
  // fields irrelevant to this prompt's rendering).
  return {
    id: 'hook_test',
    title: { de: 'Test' },
    pitch: { de: 'Test-Pitch' },
    summary: { de: 'Test-Summary' },
    sourceSectionIds: ['sec1'],
    adventureGenre: 'comedy',
    themes: ['Test'],
    naturalSize: 'standard',
    playerArchetype: { de: 'Test-Archetype' },
    playerEntityId: 'protagonist',
    protagonistEntityId: 'protagonist',
    mainCharacterEntityIds: [],
    keyLocationHints: [],
    winConditionDraft: 'Test',
    centralConflict: 'Test',
    narrativeFraming: 'within-story',
  } as unknown as AdventureHook;
}

function mkBeats(): BuildBeatsOutput {
  return {
    beats: [
      { id: 1, type: 'HOOK', title: { de: 'H' }, summary: { de: '...' }, completionCriteria: 'done', requiredItems: [] },
      { id: 2, type: 'RESOLUTION', title: { de: 'R' }, summary: { de: '...' }, completionCriteria: 'done', requiredItems: [] },
    ],
    startBeatId: 1,
    manifest: { facts: [], statusChanges: [] },
  } as unknown as BuildBeatsOutput;
}

function mkWorld(locationCount: number): BuildWorldOutput {
  const locations = Array.from({ length: locationCount }, (_, i) => ({
    id: `loc_${i + 1}`,
    name: { de: `L${i + 1}` },
    description: { de: '...' },
    npcIds: [] as string[],
    connectionIds: i === 0 ? [] : [`loc_${i}`],
    biome: 'plains' as const,
  }));
  return {
    locations,
    npcs: [],
    startLocationId: 'loc_1',
  } as unknown as BuildWorldOutput;
}

function mkItems(): BuildItemsOutput['items'] {
  return [];
}

function mkInput(targets: BuildTargets, locationCount = 8) {
  return {
    hook: mkHook(),
    beatsResult: mkBeats(),
    worldResult: mkWorld(locationCount),
    items: mkItems(),
    targetAgeGroup: '7-8' as const,
    targets,
  };
}

const targets = (overrides: Partial<BuildTargets> = {}): BuildTargets => ({
  actionBudget: 60,
  beatCount: 5,
  minLocations: 7,
  minChainHotspots: 18,
  minUseCombos: 5,
  actionsPerBeat: 12,
  ...overrides,
});

// ============================================================================
// Helpers — extract every chain-floor reference from the rendered prompt
// ============================================================================

interface ChainFloorMatch {
  value: number;
  context: string;
}

function extractChainFloors(prompt: string): ChainFloorMatch[] {
  const out: ChainFloorMatch[] = [];
  // Patterns matching every place the prompt cites a chain count.
  const patterns: RegExp[] = [
    /≥ (\d+) chain-?Interactables?/gi,
    /≥ (\d+) chain interactables?/gi,
    /unter (\d+) chain bist/gi,
    /below (\d+) chain[^\d]/gi,
    /\((\d+) − aktuelle Anzahl\)/gi,
    /\((\d+) - current count\)/gi,
    /Summe aller chain-Hotspots[^≥]*≥ (\d+)/gi,
    /Sum of chain hotspots[^≥]*≥ (\d+)/gi,
    /mindestens (\d+) chain-Einträge/gi,
    /at least (\d+) chain entries/gi,
  ];
  for (const pat of patterns) {
    pat.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pat.exec(prompt))) {
      out.push({ value: Number(m[1]), context: m[0] });
    }
  }
  return out;
}

// ============================================================================
// Tests
// ============================================================================

describe('buildInteractablesPrompt — chain-floor internal consistency', () => {
  it('all cited chain-floors agree (no 9-vs-16 split)', () => {
    // The problematic case from the 2026-05-19 build:
    //   minChainHotspots = 9, locationCount = 8
    //   → chainPerLocation = ceil(9/8) = 2, perLocCeiling = 2 * 8 = 16
    // Before the fix, the prompt cited both 9 and 16.
    const input = mkInput(targets({ minChainHotspots: 9 }), 8);
    const prompt = buildInteractablesPrompt(input, 'de');
    const floors = extractChainFloors(prompt);

    expect(floors.length).toBeGreaterThanOrEqual(3); // must find at least the main mentions
    const uniqueValues = new Set(floors.map((f) => f.value));
    expect(
      uniqueValues.size,
      `Prompt cites multiple chain-floors: ${[...uniqueValues].join(', ')}. ` +
        `Each citation:\n${floors.map((f) => `  - ${f.context}`).join('\n')}`,
    ).toBe(1);
  });

  it('the single floor cited is ≥ the per-location-aggregated minimum', () => {
    // perLocCeiling = ceil(minChainHotspots / locationCount) * locationCount
    // must be ≤ the cited floor so the LLM's per-location plan satisfies
    // the global floor without needing extra interactables.
    const input = mkInput(targets({ minChainHotspots: 9 }), 8);
    const prompt = buildInteractablesPrompt(input, 'de');
    const floors = extractChainFloors(prompt);
    const cited = floors[0]?.value ?? -1;
    const perLocCeiling = Math.ceil(9 / 8) * 8; // = 16
    expect(cited).toBeGreaterThanOrEqual(perLocCeiling);
  });

  it('works for already-aligned numbers (no per-location rounding gap)', () => {
    // 16 / 8 = 2.0 exact → chainPerLocation = 2 → 2*8 = 16, matches the
    // target. The prompt is naturally consistent here.
    const input = mkInput(targets({ minChainHotspots: 16 }), 8);
    const prompt = buildInteractablesPrompt(input, 'de');
    const floors = extractChainFloors(prompt);
    const unique = new Set(floors.map((f) => f.value));
    expect(unique.size).toBe(1);
    expect([...unique][0]).toBe(16);
  });

  it('English version is equally consistent', () => {
    const input = mkInput(targets({ minChainHotspots: 9 }), 8);
    const prompt = buildInteractablesPrompt(input, 'en');
    const floors = extractChainFloors(prompt);
    const unique = new Set(floors.map((f) => f.value));
    expect(
      unique.size,
      `EN prompt cites multiple chain-floors: ${[...unique].join(', ')}`,
    ).toBe(1);
  });
});
