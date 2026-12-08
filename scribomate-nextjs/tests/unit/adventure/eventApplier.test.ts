/**
 * eventApplier — validation + state mutation.
 *
 * Critical contract: LLM-emitted item/npc/location IDs that don't exist
 * in the skeleton MUST be dropped silently (logged WARN), not applied.
 */
import { describe, it, expect } from 'vitest';
import {
  applyEvents,
  appendTurnEntry,
  narrationFromEvents,
} from '@/lib/services/adventure/eventApplier';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  TurnEvent,
  TurnEntry,
} from '@/shared/types/adventure.types';

const skeleton: AdventureSkeleton = {
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'B1', en: 'B1' },
      summary: { de: '', en: '' },
      completionCriteria: '',
      completion: { kind: 'all-of', triggers: [] },
    },
  ],
  npcs: [
    {
      id: 'npc_lina',
      name: { de: 'Lina', en: 'Lina' },
      role: { de: '', en: '' },
      dialogueHints: { de: '', en: '' },
      initialStatus: 'neutral',
    },
  ],
  locations: [
    {
      id: 'loc_start',
      name: { de: '', en: '' },
      description: { de: '', en: '' },
      npcIds: ['npc_lina'],
      connectionIds: ['loc_garden'],
      interactables: [],
      biome: 'plains',
    },
    {
      id: 'loc_garden',
      name: { de: '', en: '' },
      description: { de: '', en: '' },
      npcIds: [],
      connectionIds: ['loc_start'],
      interactables: [],
      biome: 'plains',
    },
  ],
  items: [
    {
      id: 'item_key',
      name: { de: 'Schlüssel', en: 'Key' },
      description: { de: '', en: '' },
      purpose: 'critical',
      pickupable: true,
      initialLocation: 'loc_start',
    },
  ],
  startBeatId: 1,
  startLocationId: 'loc_start',
  winCondition: { de: '', en: '' },
  failCondition: { de: '', en: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: '', en: '' },
    look: { text: { de: '', en: '' } },
  },
};

const baseState = (): AdventureSessionState => ({
  schemaVersion: 1,
  currentBeatId: 1,
  currentLocationId: 'loc_start',
  visitedLocations: ['loc_start'],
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
});

describe('eventApplier.applyEvents', () => {
  it('inventoryAdd: applies for known item', () => {
    const result = applyEvents(baseState(), skeleton, [
      { type: 'inventoryAdd', itemId: 'item_key' },
    ]);
    expect(result.newState.inventory).toEqual(['item_key']);
    expect(result.appliedEvents).toHaveLength(1);
    expect(result.droppedEvents).toHaveLength(0);
  });

  it('inventoryAdd: drops unknown item silently', () => {
    const result = applyEvents(baseState(), skeleton, [
      { type: 'inventoryAdd', itemId: 'item_NOT_REAL' },
    ]);
    expect(result.newState.inventory).toEqual([]);
    expect(result.appliedEvents).toHaveLength(0);
    expect(result.droppedEvents).toHaveLength(1);
    expect(result.droppedEvents[0].reason).toContain('not in skeleton');
  });

  it('inventoryAdd: no-op for already-owned item', () => {
    const state = { ...baseState(), inventory: ['item_key'] };
    const result = applyEvents(state, skeleton, [
      { type: 'inventoryAdd', itemId: 'item_key' },
    ]);
    expect(result.newState.inventory).toEqual(['item_key']);
  });

  it('locationChange: applies for known location', () => {
    const result = applyEvents(baseState(), skeleton, [
      { type: 'locationChange', locationId: 'loc_garden' },
    ]);
    expect(result.newState.currentLocationId).toBe('loc_garden');
  });

  it('locationChange: drops unknown location', () => {
    const result = applyEvents(baseState(), skeleton, [
      { type: 'locationChange', locationId: 'loc_DOES_NOT_EXIST' },
    ]);
    expect(result.newState.currentLocationId).toBe('loc_start');
    expect(result.droppedEvents).toHaveLength(1);
  });

  it('locationChange: accepts asymmetric edge — target lists current as reverse', () => {
    // Defense-in-depth against build-map LLM emitting one-way edges.
    // Even if `loc_start.connectionIds` does NOT list `loc_b`, an explicit
    // back-reference `loc_b.connectionIds = ['loc_start']` is enough to
    // accept the move. Validator + walkthroughEngine already treat the
    // graph as undirected; this aligns the runtime check with that.
    // The post-processor's symmetriseConnections() pass normally fills
    // the gap, but the engine must not depend on that pass having run.
    const asymSkeleton: AdventureSkeleton = {
      ...skeleton,
      locations: [
        { ...skeleton.locations[0], connectionIds: ['loc_garden'] }, // loc_start does NOT list loc_b
        skeleton.locations[1], // loc_garden
        {
          id: 'loc_b',
          name: { de: 'B', en: 'B' },
          description: { de: '', en: '' },
          npcIds: [],
          connectionIds: ['loc_start'], // ← reverse edge only
          interactables: [],
          biome: 'plains',
        },
      ],
    };
    const result = applyEvents(baseState(), asymSkeleton, [
      { type: 'locationChange', locationId: 'loc_b' },
    ]);
    expect(result.droppedEvents).toHaveLength(0);
    expect(result.newState.currentLocationId).toBe('loc_b');
  });

  it('locationChange: rejects when neither direction lists the connection', () => {
    // Sanity check that the symmetric check still rejects genuinely
    // disconnected pairs.
    const noEdgeSkeleton: AdventureSkeleton = {
      ...skeleton,
      locations: [
        skeleton.locations[0],
        skeleton.locations[1],
        {
          id: 'loc_island',
          name: { de: 'Island', en: 'Island' },
          description: { de: '', en: '' },
          npcIds: [],
          connectionIds: [], // unreachable from anywhere
          interactables: [],
          biome: 'plains',
        },
      ],
    };
    const result = applyEvents(baseState(), noEdgeSkeleton, [
      { type: 'locationChange', locationId: 'loc_island' },
    ]);
    expect(result.droppedEvents).toHaveLength(1);
    expect(result.newState.currentLocationId).toBe('loc_start');
  });

  it('knowledgeGained: applies + dedupes by factId', () => {
    const result = applyEvents(baseState(), skeleton, [
      {
        type: 'knowledgeGained',
        factId: 'fact_1',
        summary: { de: 'X', en: 'X' },
      },
      {
        type: 'knowledgeGained',
        factId: 'fact_1', // dup
        summary: { de: 'Y', en: 'Y' },
      },
    ]);
    expect(result.newState.knowledgeGained).toHaveLength(1);
    expect(result.newState.knowledgeGained[0].id).toBe('fact_1');
  });

  it('moodChange: applies for valid moods', () => {
    const result = applyEvents(baseState(), skeleton, [
      { type: 'moodChange', mood: 'tense' },
    ]);
    expect(result.newState.currentMood).toBe('tense');
  });

  it('adventureEnded: signals end via return flag', () => {
    const result = applyEvents(baseState(), skeleton, [
      {
        type: 'adventureEnded',
        outcome: 'won',
        finalNarration: { de: 'Win!', en: 'Win!' },
      },
    ]);
    expect(result.ended).toBe('won');
  });
});

describe('eventApplier.appendTurnEntry / narrationFromEvents', () => {
  it('appendTurnEntry: appends new entry', () => {
    const entry: TurnEntry = {
      turnNumber: 1,
      beatId: 1,
      verb: 'LOOK',
      narrationSnippet: 'short',
      events: [],
      timestamp: '2026-01-01',
      locationId: 'loc_start',
    };
    const result = appendTurnEntry(baseState(), entry);
    expect(result.turnLog).toHaveLength(1);
    expect(result.turnLog[0]).toEqual(entry);
  });

  it('appendTurnEntry: caps at 30 entries', () => {
    let state = baseState();
    for (let i = 0; i < 35; i++) {
      state = appendTurnEntry(state, {
        turnNumber: i,
        beatId: 1,
        verb: 'LOOK',
        narrationSnippet: `t${i}`,
        events: [],
        timestamp: '2026-01-01',
        locationId: 'loc_start',
      });
    }
    expect(state.turnLog).toHaveLength(30);
    expect(state.turnLog[0].turnNumber).toBe(5); // earliest kept
    expect(state.turnLog[29].turnNumber).toBe(34);
  });

  it('appendTurnEntry: dedups a verbatim repeat of the previous entry', () => {
    // Fail-loop pattern: player keeps failing the same DARE, server keeps
    // emitting the same onFail narration + retry marker. Without dedup the
    // chat accumulates identical blocks.
    const failTurn: TurnEntry = {
      turnNumber: 1,
      beatId: 1,
      verb: 'DARE',
      targetId: 'ix_alchemie_notizen',
      narrationSnippet: 'Die Asche zerfällt. [[minigame:ix:ix_alchemie_notizen|🔄 Nochmal versuchen]]',
      events: [],
      timestamp: '2026-01-01',
      locationId: 'loc_start',
    };
    let state = appendTurnEntry(baseState(), failTurn);
    expect(state.turnLog).toHaveLength(1);
    // Same verb + targetId + narrationSnippet → drop.
    state = appendTurnEntry(state, { ...failTurn, turnNumber: 2, timestamp: '2026-01-02' });
    expect(state.turnLog).toHaveLength(1);
    expect(state.turnLog[0]!.turnNumber).toBe(1);
  });

  it('appendTurnEntry: appends when verb differs', () => {
    const first: TurnEntry = {
      turnNumber: 1,
      beatId: 1,
      verb: 'LOOK',
      targetId: 'ix_a',
      narrationSnippet: 'Same text',
      events: [],
      timestamp: '2026-01-01',
      locationId: 'loc_start',
    };
    let state = appendTurnEntry(baseState(), first);
    state = appendTurnEntry(state, { ...first, turnNumber: 2, verb: 'DARE' });
    expect(state.turnLog).toHaveLength(2);
  });

  it('appendTurnEntry: appends when narration differs (real progress)', () => {
    const first: TurnEntry = {
      turnNumber: 1,
      beatId: 1,
      verb: 'DARE',
      targetId: 'ix_a',
      narrationSnippet: 'First attempt narration',
      events: [],
      timestamp: '2026-01-01',
      locationId: 'loc_start',
    };
    let state = appendTurnEntry(baseState(), first);
    state = appendTurnEntry(state, {
      ...first,
      turnNumber: 2,
      narrationSnippet: 'Different narration',
    });
    expect(state.turnLog).toHaveLength(2);
  });

  it('narrationFromEvents: concatenates narration events only', () => {
    const events: TurnEvent[] = [
      { type: 'narration', text: 'First.' },
      { type: 'inventoryAdd', itemId: 'x' },
      { type: 'narration', text: 'Second.' },
    ];
    expect(narrationFromEvents(events)).toBe('First.\nSecond.');
  });

  it('narrationFromEvents: includes gateBlocked.message in the chosen locale', () => {
    const events: TurnEvent[] = [
      {
        type: 'gateBlocked',
        reason: 'wrongLocation',
        message: { de: 'Der Zapfen ist zu glatt dafür.', en: 'Too slippery.' },
      },
    ];
    expect(narrationFromEvents(events)).toBe('Der Zapfen ist zu glatt dafür.');
    expect(narrationFromEvents(events, 'en')).toBe('Too slippery.');
  });

  it('narrationFromEvents: interleaves narration + gateBlocked in order', () => {
    const events: TurnEvent[] = [
      { type: 'narration', text: 'You try.' },
      {
        type: 'gateBlocked',
        reason: 'wrongLocation',
        message: { de: 'Geht nicht.', en: 'No.' },
      },
    ];
    expect(narrationFromEvents(events)).toBe('You try.\nGeht nicht.');
  });
});
