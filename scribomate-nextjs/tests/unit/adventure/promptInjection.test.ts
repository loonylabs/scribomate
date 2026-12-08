/**
 * Sentinel-injection drift guard
 *
 * Each adventure prompt-builder takes full-context book data and must inject
 * it into the prompt string the LLM receives. If anyone refactors and
 * accidentally drops `${input.bookLoreText}` or similar from a prompt
 * template, the Live-Test would still pass (skeleton.bookLore is
 * materialised by the orchestrator, not by the LLM) — but the LLM would
 * be back in zero-context mode silently degrading skeleton quality.
 *
 * These unit tests pass uniquely-marked SENTINEL strings as the
 * lore-text input and assert the marker shows up in the final prompt.
 * Deterministic, free, runs in ms — fails instantly on regression.
 */

import { describe, it, expect } from 'vitest';
import { buildBeatsPrompt, type BuildBeatsRequest } from '@/usecases/ai-usecases/adventure/build-beats.usecase';
import { buildCastPrompt, type BuildCastRequest } from '@/usecases/ai-usecases/adventure/build-cast.usecase';
import { buildMapPrompt, type BuildMapRequest } from '@/usecases/ai-usecases/adventure/build-map.usecase';
import { buildItemsPrompt, type BuildItemsRequest } from '@/usecases/ai-usecases/adventure/build-items.usecase';
import { buildInteractablesPrompt, type BuildInteractablesRequest } from '@/usecases/ai-usecases/adventure/build-interactables.usecase';
import { buildSelfPrompt, type BuildSelfRequest } from '@/usecases/ai-usecases/adventure/build-self.usecase';
import { buildPlayTurnPrompt } from '@/usecases/ai-usecases/adventure/play-turn.usecase';
import { buildExtractPrompt } from '@/usecases/ai-usecases/adventure/extract-hooks.usecase';
import type {
  AdventureHook,
  AdventureSkeleton,
  AdventureSessionState,
  AdventureBookLore,
} from '@/shared/types/adventure.types';
import type {
  BuildBeatsOutput,
  BuildCastOutput,
  BuildWorldOutput,
  BuildInteractablesOutput,
} from '@/lib/api/schemas/adventure.schemas';
import { deriveTargets } from '@/lib/services/adventure/sizing';

const SENTINEL_LORE_TEXT =
  '<<SENTINEL_BOOK_LORE_TEXT_DO_NOT_TRIM_8e7f4c>>';

const baseHook: AdventureHook = {
  id: 'hook_test',
  title: { de: 'Test-Hook' },
  pitch: { de: 'Pitch' },
  summary: { de: 'Summary' },
  protagonistEntityId: 'ent-1',
  mainCharacterEntityIds: ['ent-1'],
  keyLocationHints: ['Wald'],
  winConditionDraft: 'Win',
  centralConflict: 'Conflict',
  failConditionHint: undefined,
  adventureGenre: 'mystery',
  themes: ['Mut'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-1'],
  playerArchetype: { de: 'Mutiger Held' },
  internalArcHint: undefined,
  playerEntityId: 'ent-1',
  narrativeFraming: 'side-quest',
};

// 7-8 + compact → beatCount 3, minLocations 4, minChainHotspots 9, minUseCombos 3
const baseTargets = deriveTargets('compact', '7-8');

describe('build-beats — Sentinel-Injection (bookLoreText)', () => {
  it('DE prompt contains the sentinel when bookLoreText is set', () => {
    const input: BuildBeatsRequest['prompt'] = {
      hook: baseHook,
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookExcerpts: [],
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildBeatsPrompt(input, 'de');
    expect(out).toContain(SENTINEL_LORE_TEXT);
  });

  it('EN prompt contains the sentinel when bookLoreText is set', () => {
    const input: BuildBeatsRequest['prompt'] = {
      hook: baseHook,
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookExcerpts: [],
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildBeatsPrompt(input, 'en');
    expect(out).toContain(SENTINEL_LORE_TEXT);
  });

  it('prompt omits sentinel when bookLoreText is undefined (backwards-compat)', () => {
    const input: BuildBeatsRequest['prompt'] = {
      hook: baseHook,
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookExcerpts: [],
    };
    const out = buildBeatsPrompt(input, 'de');
    expect(out).not.toContain(SENTINEL_LORE_TEXT);
    // …but the prompt itself is still produced (no crash on empty lore)
    expect(out).toContain('Entwirf das Beat-Skelett');
  });
});

describe('build-cast — Sentinel-Injection (bookLoreText + persona)', () => {
  const beatsResult = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'Hook' },
        summary: { de: 'Summary' },
        completionCriteria: 'criteria',
        completion: { kind: 'visited-location', locationIds: ['loc-1'] },
      },
    ],
    startBeatId: 1,
    winCondition: { de: 'Win' },
    failCondition: { de: 'Fail' },
    manifest: {
      npcs: [{ id: 'npc-1', roleHint: 'Held' }],
      locations: [{ id: 'loc-1', biomeHint: 'forest' }],
      items: [],
      facts: [],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;

  it('DE prompt contains bookLoreText sentinel + persona traits', () => {
    const input: BuildCastRequest['prompt'] = {
      hook: baseHook,
      beatsResult,
      bookExcerpts: [],
      bookCharacters: [
        {
          id: 'ent-1',
          name: 'Sentinel-Char',
          role: 'Held',
          traits: ['SENTINEL_TRAIT_alpha', 'SENTINEL_TRAIT_beta'],
          speakingStyle: 'SENTINEL_STYLE_quiet_and_precise',
          species: 'Mensch',
          isProtagonist: true,
        },
      ],
      manifest: beatsResult.manifest,
      targetAgeGroup: '7-8',
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildCastPrompt(input, 'de');
    expect(out, 'bookLoreText sentinel present').toContain(SENTINEL_LORE_TEXT);
    expect(out, 'persona traits in charactersBlock').toContain('SENTINEL_TRAIT_alpha');
    expect(out, 'persona traits in charactersBlock').toContain('SENTINEL_TRAIT_beta');
    expect(out, 'speakingStyle in charactersBlock').toContain('SENTINEL_STYLE_quiet_and_precise');
  });
});

describe('build-map — Sentinel-Injection (bookLoreText)', () => {
  const beatsResult = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'Hook' },
        summary: { de: 'Summary' },
        completionCriteria: 'criteria',
        completion: { kind: 'visited-location', locationIds: ['loc-1'] },
      },
    ],
    startBeatId: 1,
    winCondition: { de: 'Win' },
    failCondition: { de: 'Fail' },
    manifest: {
      npcs: [{ id: 'npc-1', roleHint: 'Held' }],
      locations: [{ id: 'loc-1', biomeHint: 'forest' }],
      items: [],
      facts: [],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;

  const castResult = {
    npcs: [
      {
        id: 'npc-1',
        name: { de: 'NPC' },
        role: { de: 'Held' },
        bookEntityId: undefined,
        dialogueHints: { de: 'freundlich' },
        initialStatus: 'friendly',
      },
    ],
  } as unknown as BuildCastOutput;

  it('DE prompt contains bookLoreText sentinel', () => {
    const input: BuildMapRequest['prompt'] = {
      hook: baseHook,
      beatsResult,
      castResult,
      bookExcerpts: [],
      manifest: beatsResult.manifest,
      requiredOpenLocations: [],
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildMapPrompt(input, 'de');
    expect(out).toContain(SENTINEL_LORE_TEXT);
  });
});

describe('build-items — Sentinel-Injection (bookLoreText)', () => {
  const beatsResult = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'Hook' },
        summary: { de: 'Summary' },
        completionCriteria: 'criteria',
        completion: { kind: 'visited-location', locationIds: ['loc-1'] },
      },
    ],
    startBeatId: 1,
    winCondition: { de: 'Win' },
    failCondition: { de: 'Fail' },
    manifest: {
      npcs: [],
      locations: [{ id: 'loc-1', biomeHint: 'forest' }],
      items: [{ id: 'item_test', purposeHint: 'plot' }],
      facts: [],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;

  const worldResult = {
    npcs: [],
    locations: [
      {
        id: 'loc-1',
        name: { de: 'Wald' },
        description: { de: 'Ein Wald' },
        npcIds: [],
        connectionIds: [],
        interactableIds: [],
        biome: 'forest',
      },
    ],
    startLocationId: 'loc-1',
  } as unknown as BuildWorldOutput;

  it('DE prompt contains bookLoreText sentinel', () => {
    const input: BuildItemsRequest['prompt'] = {
      hook: baseHook,
      beatsResult,
      worldResult,
      targetAgeGroup: '7-8',
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildItemsPrompt(input, 'de');
    expect(out).toContain(SENTINEL_LORE_TEXT);
  });

  it('EN prompt contains bookLoreText sentinel', () => {
    const input: BuildItemsRequest['prompt'] = {
      hook: baseHook,
      beatsResult,
      worldResult,
      targetAgeGroup: '7-8',
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildItemsPrompt(input, 'en');
    expect(out).toContain(SENTINEL_LORE_TEXT);
  });
});

describe('build-interactables — Sentinel-Injection (bookLoreText + items)', () => {
  const beatsResult = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'Hook' },
        summary: { de: 'Summary' },
        completionCriteria: 'criteria',
        completion: { kind: 'visited-location', locationIds: ['loc-1'] },
      },
    ],
    startBeatId: 1,
    winCondition: { de: 'Win' },
    failCondition: { de: 'Fail' },
    manifest: {
      npcs: [],
      locations: [{ id: 'loc-1', biomeHint: 'forest' }],
      items: [],
      facts: [],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;

  const worldResult = {
    npcs: [],
    locations: [
      {
        id: 'loc-1',
        name: { de: 'Wald' },
        description: { de: 'Ein Wald' },
        npcIds: [],
        connectionIds: [],
        interactableIds: [],
        biome: 'forest',
      },
    ],
    startLocationId: 'loc-1',
  } as unknown as BuildWorldOutput;

  it('DE prompt contains bookLoreText sentinel + items-id', () => {
    const input: BuildInteractablesRequest['prompt'] = {
      hook: baseHook,
      beatsResult,
      worldResult,
      items: [
        {
          id: 'SENTINEL_ITEM_id',
          name: { de: 'Sentinel-Item' },
          description: { de: '...' },
          purpose: 'critical',
          requiredForBeat: undefined,
          pickupable: true,
          initialLocation: 'loc-1',
        },
      ],
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookLoreText: SENTINEL_LORE_TEXT,
    };
    const out = buildInteractablesPrompt(input, 'de');
    expect(out, 'bookLoreText sentinel present').toContain(SENTINEL_LORE_TEXT);
    expect(out, 'items list contains the sentinel item id').toContain('SENTINEL_ITEM_id');
  });
});

describe('build-self — Sentinel-Injection (bookLoreText + protagonist)', () => {
  const beatsResult = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'Hook' },
        summary: { de: 'Summary' },
        completionCriteria: 'criteria',
        completion: { kind: 'visited-location', locationIds: ['loc-1'] },
      },
    ],
    startBeatId: 1,
    winCondition: { de: 'Win' },
    failCondition: { de: 'Fail' },
    manifest: {
      npcs: [],
      locations: [{ id: 'loc-1', biomeHint: 'forest' }],
      items: [],
      facts: [{ id: 'SENTINEL_FACT_id', summaryHint: 'sentinel fact' }],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;

  it('DE prompt contains bookLoreText + protagonist + facts sentinels', () => {
    const input: BuildSelfRequest['prompt'] = {
      hook: baseHook,
      beatsResult,
      items: [],
      // Minimal stubs — this unit test only asserts sentinel-string injection,
      // not NPC / interactable marker behaviour, so empty lists suffice.
      worldResult: {
        schemaVersion: 1,
        startLocationId: 'loc-1',
        npcs: [],
        locations: [
          {
            id: 'loc-1',
            name: { de: 'Loc' },
            description: { de: '' },
            npcIds: [],
            connectionIds: [],
            interactableIds: [],
            biome: 'plains',
          },
        ],
      } as unknown as BuildSelfRequest['prompt']['worldResult'],
      interactablesResult: { interactables: [] } as unknown as BuildSelfRequest['prompt']['interactablesResult'],
      targetAgeGroup: '7-8',
      bookLoreText: SENTINEL_LORE_TEXT,
      protagonistName: 'SENTINEL_PROTAGONIST_Lina',
    };
    const out = buildSelfPrompt(input, 'de');
    expect(out, 'bookLoreText sentinel present').toContain(SENTINEL_LORE_TEXT);
    expect(out, 'protagonist name present').toContain('SENTINEL_PROTAGONIST_Lina');
    expect(out, 'manifest fact id present').toContain('SENTINEL_FACT_id');
  });
});

describe('extract-hooks — Sentinel-Injection (concept + persona)', () => {
  it('emits concept fields + character traits + speakingStyle', () => {
    const out = buildExtractPrompt(
      {
        storyTitle: 'Sentinel Story',
        sectionIds: ['sec-1'],
        targetAgeGroup: '7-8',
        characters: [
          {
            id: 'ent-1',
            name: 'Sentinel-Char',
            role: 'Held',
            traits: ['SENTINEL_TRAIT_x'],
            speakingStyle: 'SENTINEL_STYLE_y',
            isProtagonist: true,
          },
        ],
        compressedSections: [
          { id: 'sec-1', name: 'Sentinel-Section', summary: 'SENTINEL_SECTION_SUMMARY_z' },
        ],
        concept: {
          title: 'Sentinel Story',
          genre: { name: 'SENTINEL_GENRE', description: 'sentinel description' },
          setting: { atmosphere: 'SENTINEL_ATMOSPHERE' },
          plot: { premise: 'SENTINEL_PREMISE', keyMoments: ['SENTINEL_KEYMOMENT_one'] },
          narrativeStyle: { tone: 'SENTINEL_TONE' },
          writingGuidance: { avoidances: 'SENTINEL_AVOID' },
        },
        sparkSeed: { childName: 'SENTINEL_CHILD', childAge: 8 },
      },
      'de',
    );

    // Persona
    expect(out).toContain('SENTINEL_TRAIT_x');
    expect(out).toContain('SENTINEL_STYLE_y');
    // Concept
    expect(out).toContain('SENTINEL_GENRE');
    expect(out).toContain('SENTINEL_ATMOSPHERE');
    expect(out).toContain('SENTINEL_PREMISE');
    expect(out).toContain('SENTINEL_KEYMOMENT_one');
    expect(out).toContain('SENTINEL_TONE');
    expect(out).toContain('SENTINEL_AVOID');
    // SparkSeed
    expect(out).toContain('SENTINEL_CHILD');
    // Compressed section text
    expect(out).toContain('SENTINEL_SECTION_SUMMARY_z');
    // The section header carries the ID — lets the LLM map sourceSectionIds
    // deterministically (instead of guessing from the order)
    expect(out).toContain('(id: sec-1)');
    // New required-field instructions
    expect(out).toContain('playerEntityId');
    expect(out).toContain('narrativeFraming');
  });
});

describe('play-turn — Sentinel-Injection (skeleton.bookLore)', () => {
  function buildSkeletonWithLore(lore: AdventureBookLore | undefined): AdventureSkeleton {
    return {
      schemaVersion: 1,
      beats: [
        {
          id: 1,
          type: 'HOOK',
          title: { de: 'Hook' },
          summary: { de: 'Summary' },
          completionCriteria: 'criteria',
          completion: { kind: 'visited-location', locationIds: ['loc-1'] },
        },
      ],
      npcs: [
        {
          id: 'npc-1',
          name: { de: 'NPC' },
          role: { de: 'Held' },
          dialogueHints: { de: 'freundlich' },
          initialStatus: 'friendly',
        },
      ],
      locations: [
        {
          id: 'loc-1',
          name: { de: 'Wald' },
          description: { de: 'Ein Wald' },
          npcIds: ['npc-1'],
          connectionIds: [],
          interactables: [],
          biome: 'forest',
        },
      ],
      items: [],
      startBeatId: 1,
      startLocationId: 'loc-1',
      winCondition: { de: 'Win' },
      failCondition: { de: 'Fail' },
      adventureGenre: 'mystery',
      themes: ['Mut'],
      playerSelf: {
        name: { de: 'Spieler' },
        look: { text: { de: 'Du siehst dich.' } },
      },
      bookLore: lore,
    };
  }

  const baseState: AdventureSessionState = {
    schemaVersion: 1,
    currentBeatId: 1,
    currentLocationId: 'loc-1',
    visitedLocations: ['loc-1'],
    inventory: [],
    knowledgeGained: [],
    npcStatuses: { 'npc-1': 'friendly' },
    beatProgress: {},
    stuckTurns: 0,
    lookCache: {},
    discoveredInteractables: {},
    turnLog: [],
    ttsEnabled: false,
    sfxEnabled: true,
    currentMood: 'peaceful',
  };

  it('DE prompt contains bookLore content when skeleton.bookLore is set', () => {
    const skeleton = buildSkeletonWithLore({
      genre: { name: 'SENTINEL_GENRE_PT', description: 'sentinel' },
      setting: { name: 'SENTINEL_SETTING_PT', atmosphere: 'sentinel-atm' },
      narrativeStyle: { tone: 'SENTINEL_TONE_PT' },
      writingGuidance: { avoidances: 'SENTINEL_AVOID_PT' },
      themes: ['SENTINEL_THEME_PT'],
      characters: [
        {
          id: 'char-1',
          name: { de: 'Sentinel-Player' },
          traits: ['SENTINEL_TRAIT_PT'],
          speakingStyle: { de: 'SENTINEL_STYLE_PT' },
          isProtagonist: true,
        },
      ],
      sectionContexts: [
        {
          id: 'sec-1',
          name: 'SECT-LABEL-PT',
          sectionOrder: 1,
          extractedAt: '2026-05-13T18:00:00Z',
          sectionHash: 'h1',
          plotProgression: 'SENTINEL_SUMMARY_PT',
          startMood: 'peaceful',
          endMood: 'peaceful',
          characters: [],
          locations: [],
          items: [],
          diceMomentSeeds: [],
          knowledgeFacts: [],
          themes: [],
        },
      ],
      narrativeFraming: 'after-story',
    });

    const out = buildPlayTurnPrompt(
      {
        skeleton,
        state: baseState,
        action: { verb: 'LOOK' },
        rolls: [],
        currentBeat: skeleton.beats[0],
        stuckHint: 0,
        targetAgeGroup: '7-8',
      },
      'de',
    );

    expect(out).toContain('SENTINEL_GENRE_PT');
    expect(out).toContain('SENTINEL_SETTING_PT');
    expect(out).toContain('SENTINEL_TONE_PT');
    expect(out).toContain('SENTINEL_AVOID_PT');
    expect(out).toContain('SENTINEL_THEME_PT');
    expect(out).toContain('SENTINEL_TRAIT_PT');
    expect(out).toContain('SENTINEL_STYLE_PT');
    expect(out).toContain('SENTINEL_SUMMARY_PT');
    expect(out).toContain('after-story');
  });

  it('prompt is well-formed even when skeleton.bookLore is undefined', () => {
    const skeleton = buildSkeletonWithLore(undefined);
    const out = buildPlayTurnPrompt(
      {
        skeleton,
        state: baseState,
        action: { verb: 'LOOK' },
        rolls: [],
        currentBeat: skeleton.beats[0],
        stuckHint: 0,
        targetAgeGroup: '7-8',
      },
      'de',
    );
    // No sentinel, but the prompt still contains the standard header
    expect(out).toContain('ADVENTURE-KONTEXT');
    expect(out).not.toContain('═══ BUCH-WELT (Runtime) ═══');
  });
});

// ============================================================================
// Genre-guidance injection — verifies that the adventureGenre field passes
// the matching genre block into every build-pass prompt. Drift guard
// against accidentally dropping the `${genreGuidance}` interpolation.
// ============================================================================

const GENRE_HEADER_DE: Record<NonNullable<AdventureHook['adventureGenre']>, string> = {
  comedy: 'KOMÖDIE',
  'comedy-snark': 'TROCKENER WITZ',
  mystery: 'DETEKTIV',
  'heroic-quest': 'HELDENREISE',
  'treasure-hunt': 'SCHATZSUCHE',
  friendship: 'FREUNDSCHAFT',
};

describe('genre-guidance — injection per build-pass', () => {
  const beatsResult = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'Hook' },
        summary: { de: 'Summary' },
        completionCriteria: 'criteria',
        completion: { kind: 'visited-location', locationIds: ['loc-1'] },
      },
    ],
    startBeatId: 1,
    winCondition: { de: 'Win' },
    failCondition: { de: 'Fail' },
    manifest: {
      npcs: [{ id: 'npc-1', roleHint: 'Held' }],
      locations: [{ id: 'loc-1', biomeHint: 'forest' }],
      items: [],
      facts: [],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;

  it.each(Object.keys(GENRE_HEADER_DE) as Array<keyof typeof GENRE_HEADER_DE>)(
    'build-beats prompt contains the genre-block header for genre=%s',
    (genre) => {
      const out = buildBeatsPrompt(
        {
          hook: { ...baseHook, adventureGenre: genre },
          targetAgeGroup: '9-11',
          targets: deriveTargets('standard', '9-11'),
          bookExcerpts: [],
        },
        'de',
      );
      expect(out).toContain(GENRE_HEADER_DE[genre]);
    },
  );

  it('build-beats prompt switches header when genre changes (comedy → mystery)', () => {
    const comedyOut = buildBeatsPrompt(
      {
        hook: { ...baseHook, adventureGenre: 'comedy' },
        targetAgeGroup: '9-11',
        targets: deriveTargets('standard', '9-11'),
        bookExcerpts: [],
      },
      'de',
    );
    const mysteryOut = buildBeatsPrompt(
      {
        hook: { ...baseHook, adventureGenre: 'mystery' },
        targetAgeGroup: '9-11',
        targets: deriveTargets('standard', '9-11'),
        bookExcerpts: [],
      },
      'de',
    );
    expect(comedyOut).toContain('KOMÖDIE');
    expect(comedyOut).not.toContain('DETEKTIV — Beat-Struktur');
    expect(mysteryOut).toContain('DETEKTIV');
    expect(mysteryOut).not.toContain('KOMÖDIE — Beat-Struktur');
  });
});

// ============================================================================
// Post-2026-05-15 Context-Injection Audit — drift guards for the 6 bugs the
// systematic audit uncovered (asymmetric context drops across passes). Each
// fix is verified by sentinel-string assertions on the prompt-builder output:
// if a refactor accidentally drops the new injection, this test fails on
// the next CI run before the LLM ever sees the regressed prompt.
//
// Mapping:
//   1. build-items     — locations[].npcIds → npcsSummary `(at <loc>)`
//   2. build-items     — manifest.items[].purposeHint surfaced in required-list
//   3. build-map       — castResult.npcs[].initialStatus → `[hostile|...]`
//   4. build-cast      — beats[].completion.npc-status → arc-tension block
//   5. build-interact. — npcs[].dialogueHints + items[].name surfaced
//   6. build-self      — NPC list + interactable list + facts.summaryHint + items[].name
//   7. play-turn       — state.npcStatuses (live) + skeleton.npcs[].dialogueHints
// ============================================================================

describe('audit-2026-05-15 — context injection sentinel guards', () => {
  // -------------------------- build-items (1 + 2) ---------------------------
  it('build-items: NPC `at <loc>` annotation + items[].purposeHint surfaced', () => {
    const input: BuildItemsRequest['prompt'] = {
      hook: baseHook,
      beatsResult: {
        schemaVersion: 1,
        beats: [
          {
            id: 1,
            type: 'HOOK',
            title: { de: 'H' },
            summary: { de: 'S' },
            completionCriteria: 'crit',
            completion: { kind: 'visited-location', locationIds: ['SENTINEL_LOC_audit'] },
          },
        ],
        startBeatId: 1,
        winCondition: { de: 'Win' },
        failCondition: { de: 'Fail' },
        manifest: {
          npcs: [],
          locations: [{ id: 'SENTINEL_LOC_audit', biomeHint: 'forest' }],
          items: [
            { id: 'SENTINEL_item_audit', purposeHint: 'SENTINEL_ITEM_HINT_audit' },
          ],
          facts: [],
        },
        worldOutlineHints: undefined,
      } as unknown as BuildBeatsOutput,
      worldResult: {
        schemaVersion: 1,
        startLocationId: 'SENTINEL_LOC_audit',
        npcs: [
          {
            id: 'SENTINEL_npc_audit',
            name: { de: 'SentNpc' },
            role: { de: 'Held' },
            dialogueHints: { de: 'leise' },
            initialStatus: 'friendly',
          },
        ],
        locations: [
          {
            id: 'SENTINEL_LOC_audit',
            name: { de: 'Wald' },
            description: { de: 'sentinel' },
            npcIds: ['SENTINEL_npc_audit'],
            connectionIds: [],
            interactableIds: [],
            biome: 'forest',
          },
        ],
      } as unknown as BuildWorldOutput,
      targetAgeGroup: '7-8',
      bookLoreText: undefined,
    };
    const out = buildItemsPrompt(input, 'de');
    expect(out, 'NPC location binding rendered').toContain('(at SENTINEL_LOC_audit)');
    expect(out, 'item purposeHint rendered').toContain('SENTINEL_ITEM_HINT_audit');
  });

  // ---------------------------- build-map (3) -------------------------------
  it('build-map: castResult.npcs[].initialStatus surfaced in castBlock', () => {
    const input: BuildMapRequest['prompt'] = {
      hook: baseHook,
      beatsResult: {
        schemaVersion: 1,
        beats: [
          {
            id: 1,
            type: 'HOOK',
            title: { de: 'H' },
            summary: { de: 'S' },
            completionCriteria: 'crit',
            completion: { kind: 'visited-location', locationIds: ['loc-1'] },
          },
        ],
        startBeatId: 1,
        winCondition: { de: 'Win' },
        failCondition: { de: 'Fail' },
        manifest: {
          npcs: [{ id: 'npc-boss-audit', roleHint: 'Boss' }],
          locations: [{ id: 'loc-1', biomeHint: 'forest' }],
          items: [],
          facts: [],
        },
        worldOutlineHints: undefined,
      } as unknown as BuildBeatsOutput,
      castResult: {
        npcs: [
          {
            id: 'npc-boss-audit',
            name: { de: 'Drache' },
            role: { de: 'Endgegner' },
            dialogueHints: { de: 'wütend' },
            initialStatus: 'hostile',
          },
        ],
      } as unknown as BuildCastOutput,
      bookExcerpts: [],
      manifest: {
        npcs: [{ id: 'npc-boss-audit', roleHint: 'Boss' }],
        locations: [{ id: 'loc-1', biomeHint: 'forest' }],
        items: [],
        facts: [],
      },
      requiredOpenLocations: [],
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookLoreText: undefined,
    };
    const out = buildMapPrompt(input, 'de');
    expect(out, 'initialStatus tag rendered').toContain('[hostile]');
  });

  // ---------------------------- build-cast (4) ------------------------------
  it('build-cast: beats[].completion npc-status predicates rendered as arc targets', () => {
    const input: BuildCastRequest['prompt'] = {
      hook: baseHook,
      beatsResult: {
        schemaVersion: 1,
        beats: [
          {
            id: 1,
            type: 'HELP',
            title: { de: 'H' },
            summary: { de: 'S' },
            completionCriteria: 'crit',
            completion: {
              kind: 'npc-status',
              npcId: 'SENTINEL_npc_arc_audit',
              status: 'friendly',
            },
          },
        ],
        startBeatId: 1,
        winCondition: { de: 'Win' },
        failCondition: { de: 'Fail' },
        manifest: {
          npcs: [{ id: 'SENTINEL_npc_arc_audit', roleHint: 'Verbündete' }],
          locations: [{ id: 'loc-1', biomeHint: 'urban' }],
          items: [],
          facts: [],
        },
        worldOutlineHints: undefined,
      } as unknown as BuildBeatsOutput,
      bookExcerpts: [],
      bookCharacters: [],
      manifest: {
        npcs: [{ id: 'SENTINEL_npc_arc_audit', roleHint: 'Verbündete' }],
        locations: [{ id: 'loc-1', biomeHint: 'urban' }],
        items: [],
        facts: [],
      },
      targetAgeGroup: '9-11',
      bookLoreText: undefined,
    };
    const out = buildCastPrompt(input, 'de');
    expect(out, 'arc target NPC rendered').toContain('SENTINEL_npc_arc_audit → friendly');
    expect(out, 'arc-tension block header rendered').toContain('PFLICHT-STATUS-ÜBERGÄNGE');
  });

  // ------------------- build-interactables (5) ------------------------------
  it('build-interactables: NPC dialogueHints + items[].name surfaced', () => {
    const input: BuildInteractablesRequest['prompt'] = {
      hook: baseHook,
      beatsResult: {
        schemaVersion: 1,
        beats: [
          {
            id: 1,
            type: 'HOOK',
            title: { de: 'H' },
            summary: { de: 'S' },
            completionCriteria: 'crit',
            completion: { kind: 'visited-location', locationIds: ['loc-1'] },
          },
        ],
        startBeatId: 1,
        winCondition: { de: 'Win' },
        failCondition: { de: 'Fail' },
        manifest: {
          npcs: [],
          locations: [{ id: 'loc-1', biomeHint: 'forest' }],
          items: [],
          facts: [],
        },
        worldOutlineHints: undefined,
      } as unknown as BuildBeatsOutput,
      worldResult: {
        schemaVersion: 1,
        startLocationId: 'loc-1',
        npcs: [
          {
            id: 'npc-voice-audit',
            name: { de: 'Held' },
            role: { de: 'Held' },
            dialogueHints: { de: 'SENTINEL_VOICE_HINT_audit' },
            initialStatus: 'friendly',
          },
        ],
        locations: [
          {
            id: 'loc-1',
            name: { de: 'Wald' },
            description: { de: '' },
            npcIds: ['npc-voice-audit'],
            connectionIds: [],
            interactableIds: [],
            biome: 'forest',
          },
        ],
      } as unknown as BuildWorldOutput,
      items: [
        {
          id: 'item-name-audit',
          name: { de: 'SENTINEL_ITEM_NAME_audit' },
          description: { de: 'd' },
          purpose: 'optional',
          pickupable: true,
          initialLocation: 'loc-1',
        } as unknown as BuildInteractablesRequest['prompt']['items'][number],
      ],
      targetAgeGroup: '7-8',
      targets: baseTargets,
      bookLoreText: undefined,
    };
    const out = buildInteractablesPrompt(input, 'de');
    expect(out, 'NPC voice hint rendered').toContain('SENTINEL_VOICE_HINT_audit');
    expect(out, 'item display name rendered').toContain('SENTINEL_ITEM_NAME_audit');
  });

  // ----------------------- build-self (6) -----------------------------------
  it('build-self: NPC list + interactable list + facts.summaryHint + items[].name surfaced', () => {
    const input: BuildSelfRequest['prompt'] = {
      hook: baseHook,
      beatsResult: {
        schemaVersion: 1,
        beats: [
          {
            id: 1,
            type: 'HOOK',
            title: { de: 'H' },
            summary: { de: 'S' },
            completionCriteria: 'crit',
            completion: { kind: 'visited-location', locationIds: ['loc-1'] },
          },
        ],
        startBeatId: 1,
        winCondition: { de: 'Win' },
        failCondition: { de: 'Fail' },
        manifest: {
          npcs: [],
          locations: [{ id: 'loc-1', biomeHint: 'forest' }],
          items: [],
          facts: [
            { id: 'SENTINEL_fact_self_audit', summaryHint: 'SENTINEL_FACT_HINT_audit' },
          ],
        },
        worldOutlineHints: undefined,
      } as unknown as BuildBeatsOutput,
      items: [
        {
          id: 'item-self-audit',
          name: { de: 'SENTINEL_ITEM_NAME_self_audit' },
          description: { de: 'd' },
          purpose: 'critical',
          pickupable: true,
          initialLocation: 'loc-1',
        } as unknown as BuildSelfRequest['prompt']['items'][number],
      ],
      worldResult: {
        schemaVersion: 1,
        startLocationId: 'loc-1',
        npcs: [
          {
            id: 'SENTINEL_npc_self_audit',
            name: { de: 'NpcDisplay' },
            role: { de: 'Helper' },
            dialogueHints: { de: 'sentinel-voice' },
            initialStatus: 'friendly',
          },
        ],
        locations: [
          {
            id: 'loc-1',
            name: { de: 'L' },
            description: { de: '' },
            npcIds: ['SENTINEL_npc_self_audit'],
            connectionIds: [],
            interactableIds: ['SENTINEL_ix_self_audit'],
            biome: 'forest',
          },
        ],
      } as unknown as BuildWorldOutput,
      interactablesResult: {
        interactables: [
          {
            id: 'SENTINEL_ix_self_audit',
            name: { de: 'Truhe' },
            look: { text: { de: '' } },
            locationId: 'loc-1',
            tier: 'chain',
            defaultGateMessage: { de: '' },
          },
        ],
      } as unknown as BuildInteractablesOutput,
      targetAgeGroup: '7-8',
      bookLoreText: undefined,
      protagonistName: 'TestHero',
    };
    const out = buildSelfPrompt(input, 'de');
    expect(out, 'NPC id surfaced').toContain('SENTINEL_npc_self_audit');
    expect(out, 'interactable id surfaced').toContain('SENTINEL_ix_self_audit');
    expect(out, 'fact summaryHint surfaced').toContain('SENTINEL_FACT_HINT_audit');
    expect(out, 'item display name surfaced').toContain('SENTINEL_ITEM_NAME_self_audit');
  });

  // ----------------------- play-turn (7) ------------------------------------
  it('play-turn: live state.npcStatuses overrides initialStatus AND dialogueHints surface', () => {
    const skeleton: AdventureSkeleton = {
      schemaVersion: 1,
      beats: [
        {
          id: 1,
          type: 'HOOK',
          title: { de: 'Hook' },
          summary: { de: 'S' },
          completionCriteria: 'crit',
          completion: { kind: 'visited-location', locationIds: ['loc-1'] },
        },
      ],
      npcs: [
        {
          id: 'npc-live-audit',
          name: { de: 'Wache' },
          role: { de: 'Guard' },
          dialogueHints: { de: 'SENTINEL_VOICE_LIVE_audit' },
          initialStatus: 'hostile',
        },
      ],
      locations: [
        {
          id: 'loc-1',
          name: { de: 'Halle' },
          description: { de: 'eine Halle' },
          npcIds: ['npc-live-audit'],
          connectionIds: [],
          interactables: [],
          biome: 'urban',
        },
      ],
      items: [],
      startBeatId: 1,
      startLocationId: 'loc-1',
      winCondition: { de: 'Win' },
      failCondition: { de: 'Fail' },
      adventureGenre: 'mystery',
      themes: ['Mut'],
      playerSelf: {
        name: { de: 'Spieler' },
        look: { text: { de: 'Du.' } },
      },
    };

    const state: AdventureSessionState = {
      schemaVersion: 1,
      currentBeatId: 1,
      currentLocationId: 'loc-1',
      visitedLocations: ['loc-1'],
      inventory: [],
      knowledgeGained: [],
      // Live status FLIPPED from hostile → friendly: the prompt must reflect
      // 'friendly' (= live), not 'hostile' (= build-time initialStatus).
      npcStatuses: { 'npc-live-audit': 'friendly' },
      beatProgress: {},
      stuckTurns: 0,
      lookCache: {},
      discoveredInteractables: {},
      turnLog: [],
      ttsEnabled: false,
      sfxEnabled: true,
      currentMood: 'peaceful',
    };

    const out = buildPlayTurnPrompt(
      {
        skeleton,
        state,
        action: { verb: 'LOOK' },
        rolls: [],
        currentBeat: skeleton.beats[0],
        stuckHint: 0,
        targetAgeGroup: '7-8',
      },
      'de',
    );
    expect(out, 'live status (friendly) rendered').toContain('[friendly]');
    expect(out, 'live status overrides hostile initialStatus').not.toContain('[hostile]');
    expect(out, 'dialogueHints voice surfaces in npcsHere').toContain('SENTINEL_VOICE_LIVE_audit');
  });
});

// ============================================================================
// play-turn — marker-example contamination: the examples for
// `[[__player_self__|<name>]]` in rule 5d must NEVER contain a hardcoded
// player name. They must inject `skeleton.playerSelf.name` — otherwise
// the LLM sees a foreign name ("Marit") as a worked example on every
// action and may copy it verbatim. Drift guard against an earlier prompt
// slip that showed up in manual test runs (all stray "Marit" markers came
// from the prompt examples, not from output drift — but the risk stays
// latent without this test).
// ============================================================================

describe('play-turn — Marker-Example uses real playerSelf.name (no hardcoded Marit)', () => {
  function skeletonWithPlayerName(playerName: string): AdventureSkeleton {
    return {
      schemaVersion: 1,
      beats: [
        {
          id: 1,
          type: 'HOOK',
          title: { de: 'Hook' },
          summary: { de: 'Summary' },
          completionCriteria: 'criteria',
          completion: { kind: 'visited-location', locationIds: ['loc-1'] },
        },
      ],
      npcs: [],
      locations: [
        {
          id: 'loc-1',
          name: { de: 'Wald' },
          description: { de: 'Ein Wald' },
          npcIds: [],
          connectionIds: [],
          interactables: [],
          biome: 'forest',
        },
      ],
      items: [],
      startBeatId: 1,
      startLocationId: 'loc-1',
      winCondition: { de: 'Win' },
      failCondition: { de: 'Fail' },
      adventureGenre: 'mystery',
      themes: [],
      playerSelf: {
        name: { de: playerName, en: playerName },
        look: { text: { de: 'Du siehst dich.' } },
      },
    };
  }

  const baseState: AdventureSessionState = {
    schemaVersion: 1,
    currentBeatId: 1,
    currentLocationId: 'loc-1',
    visitedLocations: ['loc-1'],
    inventory: [],
    knowledgeGained: [],
    npcStatuses: {},
    beatProgress: {},
    stuckTurns: 0,
    lookCache: {},
    discoveredInteractables: {},
    turnLog: [],
    ttsEnabled: false,
    sfxEnabled: true,
    currentMood: 'peaceful',
  };

  it('DE prompt example uses Kastor (not Marit) when player is Kastor', () => {
    const skeleton = skeletonWithPlayerName('Kastor');
    const out = buildPlayTurnPrompt(
      {
        skeleton,
        state: baseState,
        action: { verb: 'LOOK' },
        rolls: [],
        currentBeat: skeleton.beats[0],
        stuckHint: 0,
        targetAgeGroup: '9-11',
      },
      'de',
    );

    // The hardcoded "Marit" marker example must NOT appear when the real
    // player is named differently. The example must use the actual name.
    expect(out, 'hardcoded Marit leaks into DE prompt').not.toContain(
      '[[__player_self__|Marit]]',
    );
    expect(out, 'Kastor marker example appears in DE prompt').toContain(
      '[[__player_self__|Kastor]]',
    );
  });

  it('EN prompt example uses Kastor (not Marit) when player is Kastor', () => {
    const skeleton = skeletonWithPlayerName('Kastor');
    const out = buildPlayTurnPrompt(
      {
        skeleton,
        state: baseState,
        action: { verb: 'LOOK' },
        rolls: [],
        currentBeat: skeleton.beats[0],
        stuckHint: 0,
        targetAgeGroup: '9-11',
      },
      'en',
    );

    expect(out, 'hardcoded Marit leaks into EN prompt').not.toContain(
      '[[__player_self__|Marit]]',
    );
    expect(out, 'Kastor marker example appears in EN prompt').toContain(
      '[[__player_self__|Kastor]]',
    );
  });

  it('DE prompt example uses Marit when player IS actually Marit (no false positive)', () => {
    const skeleton = skeletonWithPlayerName('Marit');
    const out = buildPlayTurnPrompt(
      {
        skeleton,
        state: baseState,
        action: { verb: 'LOOK' },
        rolls: [],
        currentBeat: skeleton.beats[0],
        stuckHint: 0,
        targetAgeGroup: '9-11',
      },
      'de',
    );
    expect(out).toContain('[[__player_self__|Marit]]');
  });
});
