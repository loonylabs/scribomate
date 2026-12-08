/**
 * triggerEvaluator — code-side beat-completion predicate.
 */
import { describe, it, expect } from 'vitest';
import { evaluateTrigger } from '@/lib/services/adventure/triggerEvaluator';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  BeatCompletionTrigger,
  AdventureBeat,
  CombatBeat,
  KnowledgeFact,
} from '@/shared/types/adventure.types';

// ============================================================================
// Builders
// ============================================================================

const fact = (id: string): KnowledgeFact => ({
  id,
  summary: { de: id, en: id },
  gainedAt: new Date().toISOString(),
});

const state = (
  overrides: Partial<AdventureSessionState> = {},
): AdventureSessionState => ({
  schemaVersion: 1,
  currentBeatId: 1,
  currentLocationId: 'loc_a',
  visitedLocations: ['loc_a'],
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
  ...overrides,
});

const trigger = {
  completion: { kind: 'has-item' as const, itemIds: ['x'] },
};

const beat = (id: number, overrides: Partial<AdventureBeat> = {}): AdventureBeat => ({
  id,
  type: 'OBSTACLE',
  title: { de: `Beat ${id}`, en: `Beat ${id}` },
  summary: { de: '...', en: '...' },
  completionCriteria: 'done',
  completion: { kind: 'all-of', triggers: [] },
  ...overrides,
});

const combatBeat = (id: number, overrides: Partial<CombatBeat> = {}): CombatBeat => ({
  ...(beat(id) as Omit<CombatBeat, 'type' | 'opponentNpcId' | 'requiredSuccesses' | 'maxAttempts' | 'difficulty'>),
  type: 'COMBAT',
  opponentNpcId: 'npc_boss',
  requiredSuccesses: 2,
  maxAttempts: 5,
  difficulty: 'medium',
  ...overrides,
});

const skeleton = (
  overrides: Partial<AdventureSkeleton> = {},
): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [beat(1, { type: 'HOOK' }), beat(2, { type: 'RESOLUTION' })],
  npcs: [],
  locations: [
    {
      id: 'loc_a',
      name: { de: 'A', en: 'A' },
      description: { de: '...', en: '...' },
      npcIds: [],
      connectionIds: [],
      interactables: [],
      biome: 'plains',
    },
  ],
  items: [],
  startBeatId: 1,
  startLocationId: 'loc_a',
  winCondition: { de: 'w', en: 'w' },
  failCondition: { de: 'l', en: 'l' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: '', en: '' },
    look: { text: { de: '', en: '' } },
  },
  ...overrides,
});

// ============================================================================
// Primitives
// ============================================================================

describe('evaluateTrigger — has-item', () => {
  it('true when every itemId is in inventory', () => {
    const t: BeatCompletionTrigger = { kind: 'has-item', itemIds: ['a', 'b'] };
    expect(evaluateTrigger(t, state({ inventory: ['a', 'b', 'c'] }), skeleton())).toBe(true);
  });

  it('false when one itemId is missing', () => {
    const t: BeatCompletionTrigger = { kind: 'has-item', itemIds: ['a', 'b'] };
    expect(evaluateTrigger(t, state({ inventory: ['a'] }), skeleton())).toBe(false);
  });

  it('false when inventory is empty', () => {
    const t: BeatCompletionTrigger = { kind: 'has-item', itemIds: ['a'] };
    expect(evaluateTrigger(t, state(), skeleton())).toBe(false);
  });
});

describe('evaluateTrigger — has-knowledge', () => {
  it('true when every factId in knowledgeGained', () => {
    const t: BeatCompletionTrigger = { kind: 'has-knowledge', factIds: ['f1', 'f2'] };
    expect(
      evaluateTrigger(
        t,
        state({ knowledgeGained: [fact('f1'), fact('f2'), fact('f3')] }),
        skeleton(),
      ),
    ).toBe(true);
  });

  it('false when one factId missing', () => {
    const t: BeatCompletionTrigger = { kind: 'has-knowledge', factIds: ['f1', 'f2'] };
    expect(
      evaluateTrigger(t, state({ knowledgeGained: [fact('f1')] }), skeleton()),
    ).toBe(false);
  });
});

describe('evaluateTrigger — visited-location', () => {
  it('true when every locationId visited', () => {
    const t: BeatCompletionTrigger = {
      kind: 'visited-location',
      locationIds: ['loc_a', 'loc_b'],
    };
    expect(
      evaluateTrigger(t, state({ visitedLocations: ['loc_a', 'loc_b', 'loc_c'] }), skeleton()),
    ).toBe(true);
  });

  it('false when one location not yet visited', () => {
    const t: BeatCompletionTrigger = {
      kind: 'visited-location',
      locationIds: ['loc_a', 'loc_b'],
    };
    expect(evaluateTrigger(t, state({ visitedLocations: ['loc_a'] }), skeleton())).toBe(false);
  });
});

describe('evaluateTrigger — npc-status', () => {
  it('true when npc has matching status', () => {
    const t: BeatCompletionTrigger = {
      kind: 'npc-status',
      npcId: 'npc_x',
      status: 'friendly',
    };
    expect(
      evaluateTrigger(t, state({ npcStatuses: { npc_x: 'friendly' } }), skeleton()),
    ).toBe(true);
  });

  it('false when npc status does not match', () => {
    const t: BeatCompletionTrigger = {
      kind: 'npc-status',
      npcId: 'npc_x',
      status: 'friendly',
    };
    expect(
      evaluateTrigger(t, state({ npcStatuses: { npc_x: 'hostile' } }), skeleton()),
    ).toBe(false);
  });

  it('false when npc not in npcStatuses', () => {
    const t: BeatCompletionTrigger = {
      kind: 'npc-status',
      npcId: 'npc_x',
      status: 'friendly',
    };
    expect(evaluateTrigger(t, state(), skeleton())).toBe(false);
  });
});

describe('evaluateTrigger — combat-won', () => {
  const s = skeleton({
    beats: [beat(1, { type: 'HOOK' }), combatBeat(2, { opponentNpcId: 'npc_boss', requiredSuccesses: 2 }), beat(3, { type: 'RESOLUTION' })],
  });

  it('true when corresponding combat beat reached requiredSuccesses', () => {
    const t: BeatCompletionTrigger = { kind: 'combat-won', opponentNpcId: 'npc_boss' };
    const st = state({
      beatProgress: { 2: { successes: 2, attempts: 3, startedAt: 'now' } },
    });
    expect(evaluateTrigger(t, st, s)).toBe(true);
  });

  it('false when not enough successes', () => {
    const t: BeatCompletionTrigger = { kind: 'combat-won', opponentNpcId: 'npc_boss' };
    const st = state({
      beatProgress: { 2: { successes: 1, attempts: 3, startedAt: 'now' } },
    });
    expect(evaluateTrigger(t, st, s)).toBe(false);
  });

  it('false when no matching combat beat exists', () => {
    const t: BeatCompletionTrigger = { kind: 'combat-won', opponentNpcId: 'npc_ghost' };
    expect(evaluateTrigger(t, state(), s)).toBe(false);
  });

  it('false when beatProgress entry missing', () => {
    const t: BeatCompletionTrigger = { kind: 'combat-won', opponentNpcId: 'npc_boss' };
    expect(evaluateTrigger(t, state(), s)).toBe(false);
  });
});

// ============================================================================
// Composites
// ============================================================================

describe('evaluateTrigger — all-of (AND)', () => {
  it('true when all sub-triggers hold', () => {
    const t: BeatCompletionTrigger = {
      kind: 'all-of',
      triggers: [
        { kind: 'has-item', itemIds: ['a'] },
        { kind: 'has-knowledge', factIds: ['f1'] },
      ],
    };
    const st = state({ inventory: ['a'], knowledgeGained: [fact('f1')] });
    expect(evaluateTrigger(t, st, skeleton())).toBe(true);
  });

  it('false when one sub-trigger fails', () => {
    const t: BeatCompletionTrigger = {
      kind: 'all-of',
      triggers: [
        { kind: 'has-item', itemIds: ['a'] },
        { kind: 'has-knowledge', factIds: ['f1'] },
      ],
    };
    const st = state({ inventory: ['a'] }); // missing knowledge
    expect(evaluateTrigger(t, st, skeleton())).toBe(false);
  });

  it('true on empty triggers list (vacuous)', () => {
    expect(evaluateTrigger({ kind: 'all-of', triggers: [] }, state(), skeleton())).toBe(true);
  });
});

describe('evaluateTrigger — any-of (OR)', () => {
  it('true when at least one sub-trigger holds', () => {
    const t: BeatCompletionTrigger = {
      kind: 'any-of',
      triggers: [
        { kind: 'has-item', itemIds: ['a'] },
        { kind: 'npc-status', npcId: 'npc_x', status: 'friendly' },
      ],
    };
    expect(
      evaluateTrigger(t, state({ npcStatuses: { npc_x: 'friendly' } }), skeleton()),
    ).toBe(true);
  });

  it('false when all sub-triggers fail', () => {
    const t: BeatCompletionTrigger = {
      kind: 'any-of',
      triggers: [
        { kind: 'has-item', itemIds: ['a'] },
        { kind: 'has-knowledge', factIds: ['f1'] },
      ],
    };
    expect(evaluateTrigger(t, state(), skeleton())).toBe(false);
  });

  it('false on empty triggers list (vacuous)', () => {
    expect(evaluateTrigger({ kind: 'any-of', triggers: [] }, state(), skeleton())).toBe(false);
  });
});

describe('evaluateTrigger — nested composites', () => {
  it('any-of containing all-of resolves correctly', () => {
    // (item_a AND fact_f1) OR (npc_x friendly)
    const t: BeatCompletionTrigger = {
      kind: 'any-of',
      triggers: [
        {
          kind: 'all-of',
          triggers: [
            { kind: 'has-item', itemIds: ['a'] },
            { kind: 'has-knowledge', factIds: ['f1'] },
          ],
        },
        { kind: 'npc-status', npcId: 'npc_x', status: 'friendly' },
      ],
    };
    // First branch: has item only — fails AND
    // Second branch: NPC not friendly — fails too
    expect(
      evaluateTrigger(t, state({ inventory: ['a'] }), skeleton()),
    ).toBe(false);

    // Add the fact: first branch holds → any-of true
    expect(
      evaluateTrigger(
        t,
        state({ inventory: ['a'], knowledgeGained: [fact('f1')] }),
        skeleton(),
      ),
    ).toBe(true);

    // Drop the item but flip NPC: second branch holds
    expect(
      evaluateTrigger(t, state({ npcStatuses: { npc_x: 'friendly' } }), skeleton()),
    ).toBe(true);
  });
});
