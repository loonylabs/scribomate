/**
 * L2 — Recorded-Fixture Regressions
 *
 * These tests feed LLM-output-shaped fixtures for the adventure-mode
 * talking-object NPC regression into our sanitiser + validator,
 * asserting the defenses catch the bugs.
 *
 * The fixtures are invented (a made-up book, "Malu und der Tee für den
 * Eismarkt"), but reproduce the recorded shape of the extract-section-context
 * and build-actions responses that triggered the regression: a talking-kettle
 * NPC classified as an item, and a phantom critical item colliding with it.
 *
 * Deterministic, kostenlos. Runs in normal test suite.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { filterCharacterItemsFromSection } from '@/lib/services/adventure/promptBlocks';
import { validateSkeleton } from '@/lib/services/adventure/skeletonValidator';
import type { BuildTargets } from '@/lib/services/adventure/sizing';

// Permissive targets — this fixture-regression test is about the item/NPC
// name-collision defense, not about target floors.
const LAX_TARGETS: BuildTargets = {
  actionBudget: 0,
  beatCount: 0,
  minLocations: 1,
  minChainHotspots: 0,
  minUseCombos: 0,
  actionsPerBeat: 0,
};
import type {
  AdventureSectionContext,
  AdventureSkeleton,
  AdventureItem,
  AdventureNPC,
  AdventureLocation,
  AdventureBeat,
} from '@/shared/types/adventure.types';

const fixturesDir = path.join(__dirname, 'fixtures');

interface SectionContextFixture extends Omit<AdventureSectionContext, 'id' | 'extractedAt' | 'sectionHash'> {
  _meta: {
    source: string;
    book: string;
    section: number;
    section_name: string;
    regression: string;
    knownCharacterNamesInBook: string[];
  };
}

interface BuildActionsFixture {
  _meta: {
    source: string;
    book: string;
    regression: string;
    manifestRequiredItems: string[];
  };
  items: AdventureItem[];
  npcsFromBuildCast: Array<{ id: string; name: { de: string; en?: string } }>;
}

function loadJson<T>(name: string): T {
  const raw = fs.readFileSync(path.join(fixturesDir, name), 'utf8');
  return JSON.parse(raw) as T;
}

// ============================================================================
// Section-Context fixture — sanitiser must strip "Der Pfeifer (Wasserkessel)"
// ============================================================================

describe('L2 — Section-Context sanitiser against recorded-shape LLM output', () => {
  const fx = loadJson<SectionContextFixture>('malu-section4-pfeifer-as-item.json');

  it('confirms the fixture contains the bug (Pfeifer as item)', () => {
    // Without this guard the regression-test could silently rot if the
    // fixture is edited. Asserts the fixture still mirrors the bug.
    const itemNames = fx.items.map((i) => i.name);
    expect(itemNames).toContain('Der Pfeifer (Wasserkessel)');
  });

  it('strips the misclassified Pfeifer item when book character names are passed', () => {
    // Reconstruct the AdventureSectionContext shape the sanitiser expects.
    const ctx: AdventureSectionContext = {
      id: 'sec-test',
      sectionOrder: fx._meta.section,
      name: fx._meta.section_name,
      extractedAt: '2026-01-01T00:00:00.000Z',
      sectionHash: 'h-fixture',
      plotProgression: fx.plotProgression,
      innerMotivation: fx.innerMotivation,
      startMood: fx.startMood,
      endMood: fx.endMood,
      moodTransitionTrigger: fx.moodTransitionTrigger,
      characters: fx.characters,
      locations: fx.locations,
      items: fx.items,
      diceMomentSeeds: fx.diceMomentSeeds,
      knowledgeFacts: fx.knowledgeFacts,
      themes: fx.themes,
      emotionalTurningPoint: fx.emotionalTurningPoint,
      setsUpForNext: fx.setsUpForNext,
      paysBackFromPrevious: fx.paysBackFromPrevious,
    };

    const cleaned = filterCharacterItemsFromSection(ctx, fx._meta.knownCharacterNamesInBook);

    const cleanedNames = cleaned.items.map((i) => i.name);
    expect(cleanedNames).not.toContain('Der Pfeifer (Wasserkessel)');
    // The legit item must survive
    expect(cleanedNames).toContain('Die Hagebuttendose');
  });
});

// ============================================================================
// Build-Items fixture — validator must reject the phantom item via the
// item-npc-name-collision deadlock. (The fixture predates the items/
// interactables/self split but still validates the collision contract.)
// ============================================================================

describe('L2 — Skeleton validator against recorded-shape build-items output', () => {
  const fx = loadJson<BuildActionsFixture>('malu-buildactions-duplicate-item.json');

  it('confirms the fixture contains the bug (phantom item_kessel_pfeifer)', () => {
    const itemIds = fx.items.map((i) => i.id);
    expect(itemIds).toContain('item_kessel_pfeifer');
    const pfeiferItem = fx.items.find((i) => i.id === 'item_kessel_pfeifer');
    expect(pfeiferItem?.name.de).toBe('Der Pfeifer');
    expect(pfeiferItem?.purpose).toBe('critical');
    // Manifest only lists 2 critical items
    expect(fx._meta.manifestRequiredItems).toEqual(['bootstau_der_kringel', 'schluessel_zum_holzschuppen']);
  });

  it('validator flags the item-npc-name-collision in the fixture skeleton', () => {
    // Build a minimal valid skeleton around the fixture items + npcs.
    // Locations and beats are stubbed enough to make the rest of the
    // validator happy; only the collision-rule under test must fire.
    const npcs: AdventureNPC[] = fx.npcsFromBuildCast.map((n) => ({
      id: n.id,
      name: { de: n.name.de, en: n.name.de },
      role: { de: 'role', en: 'role' },
      dialogueHints: { de: '...', en: '...' },
      initialStatus: 'friendly',
    }));

    const locations: AdventureLocation[] = [
      {
        id: 'loc_malu_hausboot',
        name: { de: 'Hausboot Kringel', en: 'Houseboat Kringel' },
        description: { de: '...', en: '...' },
        npcIds: npcs.map((n) => n.id), // place all NPCs here to satisfy orphan-check
        connectionIds: ['schilfinsel', 'knauserichs_holzlager'],
        interactables: [],
        biome: 'plains',
      },
      {
        id: 'schilfinsel',
        name: { de: 'Schilfinsel', en: 'Reed island' },
        description: { de: '...', en: '...' },
        npcIds: [],
        connectionIds: ['loc_malu_hausboot'],
        interactables: [],
        biome: 'plains',
        requiredBeatId: 1,
      },
      {
        id: 'knauserichs_holzlager',
        name: { de: 'Holzlager', en: 'Woodpile' },
        description: { de: '...', en: '...' },
        npcIds: [],
        connectionIds: ['loc_malu_hausboot'],
        interactables: [],
        biome: 'plains',
        requiredBeatId: 3,
      },
    ];

    const beats: AdventureBeat[] = [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'H', en: 'H' },
        summary: { de: '.', en: '.' },
        completionCriteria: 'x',
        completion: { kind: 'all-of', triggers: [] },
      },
      {
        id: 2,
        type: 'RESOLUTION',
        title: { de: 'R', en: 'R' },
        summary: { de: '.', en: '.' },
        completionCriteria: 'x',
        completion: { kind: 'all-of', triggers: [] },
      },
    ];

    const skeleton: AdventureSkeleton = {
      schemaVersion: 1,
      beats,
      npcs,
      locations,
      items: fx.items, // the fixture items — includes the phantom one
      startBeatId: 1,
      startLocationId: 'loc_malu_hausboot',
      winCondition: { de: 'w', en: 'w' },
      failCondition: { de: 'f', en: 'f' },
      adventureGenre: 'mystery',
      themes: [],
      playerSelf: { name: { de: '', en: '' }, look: { text: { de: '', en: '' } } },
    };

    const result = validateSkeleton(skeleton, LAX_TARGETS);

    expect(result.deadlocks).toContainEqual({
      kind: 'item-npc-name-collision',
      itemId: 'item_kessel_pfeifer',
      npcId: 'pfeifer',
      collidingName: 'Der Pfeifer',
    });
  });
});
