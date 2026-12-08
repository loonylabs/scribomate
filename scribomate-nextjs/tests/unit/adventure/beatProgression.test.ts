/**
 * beatProgression — gating + combat-counter behaviour.
 */
import { describe, it, expect } from 'vitest';
import {
  checkGate,
  applyCombatRoll,
  isCombatBeat,
  nextBeatAfter,
  applyBeatCompletion,
  maybeAdvanceBeat,
} from '@/lib/services/adventure/beatProgression';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  AdventureBeat,
  CombatBeat,
  BeatProgress,
} from '@/shared/types/adventure.types';

const baseState = (overrides: Partial<AdventureSessionState> = {}): AdventureSessionState => ({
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

const beatBase = (overrides: Partial<AdventureBeat> = {}): AdventureBeat => ({
  id: 1,
  type: 'OBSTACLE',
  title: { de: 'Test', en: 'Test' },
  summary: { de: '...', en: '...' },
  completionCriteria: 'done',
  completion: { kind: 'all-of', triggers: [] },
  ...overrides,
});

const combatBeat = (overrides: Partial<CombatBeat> = {}): CombatBeat => ({
  ...(beatBase() as Omit<CombatBeat, 'type' | 'opponentNpcId' | 'requiredSuccesses' | 'maxAttempts' | 'difficulty'>),
  type: 'COMBAT',
  opponentNpcId: 'npc_goblin',
  requiredSuccesses: 2,
  maxAttempts: 5,
  difficulty: 'medium',
  ...overrides,
});

describe('beatProgression.checkGate', () => {
  it('passes when no requirements', () => {
    expect(checkGate(baseState(), beatBase())).toEqual({ gated: false });
  });

  it('gates when requiredItem missing', () => {
    const result = checkGate(
      baseState({ inventory: ['lupe'] }),
      beatBase({
        requiredItems: ['drachentoeter'],
        gateMessage: { de: 'Du brauchst das Schwert!', en: 'You need the sword!' },
      }),
    );
    expect(result.gated).toBe(true);
    if (result.gated) {
      expect(result.reason).toBe('requiredItem');
      expect(result.missing).toContain('drachentoeter');
      expect(result.message).toEqual({ de: 'Du brauchst das Schwert!', en: 'You need the sword!' });
    }
  });

  it('passes when requiredItem present', () => {
    const result = checkGate(
      baseState({ inventory: ['drachentoeter'] }),
      beatBase({ requiredItems: ['drachentoeter'] }),
    );
    expect(result.gated).toBe(false);
  });

  it('gates when requiredKnowledge missing', () => {
    const result = checkGate(
      baseState(),
      beatBase({ requiredKnowledge: ['fact_alibi'] }),
    );
    expect(result.gated).toBe(true);
    if (result.gated) {
      expect(result.reason).toBe('requiredKnowledge');
    }
  });
});

describe('beatProgression.applyCombatRoll', () => {
  const beat = combatBeat();
  const freshProgress: BeatProgress = { successes: 0, attempts: 0, startedAt: '2026-01-01' };

  it('success increments both counters', () => {
    const { progress, outcome } = applyCombatRoll(beat, freshProgress, 'success');
    expect(progress.successes).toBe(1);
    expect(progress.attempts).toBe(1);
    expect(outcome).toBe('continue');
  });

  it('partial increments only attempts (no progress)', () => {
    const { progress, outcome } = applyCombatRoll(beat, freshProgress, 'partial');
    expect(progress.successes).toBe(0);
    expect(progress.attempts).toBe(1);
    expect(outcome).toBe('continue');
  });

  it('fail increments only attempts', () => {
    const { progress, outcome } = applyCombatRoll(beat, freshProgress, 'fail');
    expect(progress.successes).toBe(0);
    expect(progress.attempts).toBe(1);
    expect(outcome).toBe('continue');
  });

  it('won at requiredSuccesses', () => {
    const at1: BeatProgress = { successes: 1, attempts: 2, startedAt: '' };
    const { progress, outcome } = applyCombatRoll(beat, at1, 'success');
    expect(progress.successes).toBe(2);
    expect(outcome).toBe('won');
  });

  it('lost at maxAttempts without enough successes', () => {
    const nearMax: BeatProgress = { successes: 1, attempts: 4, startedAt: '' };
    const { progress, outcome } = applyCombatRoll(beat, nearMax, 'fail');
    expect(progress.attempts).toBe(5);
    expect(outcome).toBe('lost');
  });
});

describe('beatProgression.nextBeatAfter / applyBeatCompletion', () => {
  const skeleton: AdventureSkeleton = {
    schemaVersion: 1,
    beats: [beatBase({ id: 1 }), beatBase({ id: 2 }), beatBase({ id: 3, type: 'RESOLUTION' })],
    npcs: [],
    locations: [
      { id: 'loc_a', name: { de: 'A', en: 'A' }, description: { de: '', en: '' }, npcIds: [], connectionIds: [], interactables: [], biome: 'plains' },
    ],
    items: [],
    startBeatId: 1,
    startLocationId: 'loc_a',
    winCondition: { de: '', en: '' },
    failCondition: { de: '', en: '' },
    adventureGenre: 'friendship',
    themes: [],
    playerSelf: {
      name: { de: '', en: '' },
      look: { text: { de: '', en: '' } },
    },
  };

  it('nextBeatAfter returns next id', () => {
    expect(nextBeatAfter(1, skeleton)?.id).toBe(2);
    expect(nextBeatAfter(2, skeleton)?.id).toBe(3);
    expect(nextBeatAfter(3, skeleton)).toBeNull();
  });

  it('applyBeatCompletion advances and resets stuckTurns', () => {
    const before = baseState({ currentBeatId: 1, stuckTurns: 5 });
    const after = applyBeatCompletion(before, skeleton);
    expect(after.currentBeatId).toBe(2);
    expect(after.stuckTurns).toBe(0);
    expect(after.beatProgress[2]).toBeDefined();
  });

  it('isCombatBeat type-guard', () => {
    expect(isCombatBeat(beatBase())).toBe(false);
    expect(isCombatBeat(combatBeat())).toBe(true);
  });
});

describe('beatProgression.maybeAdvanceBeat', () => {
  const skel = (beats: AdventureBeat[]): AdventureSkeleton => ({
    schemaVersion: 1,
    beats,
    npcs: [],
    locations: [
      { id: 'loc_a', name: { de: 'A', en: 'A' }, description: { de: '', en: '' }, npcIds: [], connectionIds: ['loc_b'], interactables: [], biome: 'plains' },
      { id: 'loc_b', name: { de: 'B', en: 'B' }, description: { de: '', en: '' }, npcIds: [], connectionIds: ['loc_a'], interactables: [], biome: 'plains' },
    ],
    items: [],
    startBeatId: 1,
    startLocationId: 'loc_a',
    winCondition: { de: 'gewonnen', en: 'won' },
    failCondition: { de: '', en: '' },
    adventureGenre: 'friendship',
    themes: [],
    playerSelf: { name: { de: '', en: '' }, look: { text: { de: '', en: '' } } },
  });

  it('returns advanced=false when trigger not satisfied', () => {
    const skeleton = skel([
      beatBase({ id: 1, completion: { kind: 'visited-location', locationIds: ['loc_b'] } }),
      beatBase({ id: 2 }),
    ]);
    const state = baseState({ currentBeatId: 1, visitedLocations: ['loc_a'] });
    const result = maybeAdvanceBeat(state, skeleton);
    expect(result.advanced).toBe(false);
    expect(result.state).toBe(state);
  });

  it('advances and emits beatCompleted when satisfied (non-last beat)', () => {
    const skeleton = skel([
      beatBase({ id: 1, completion: { kind: 'visited-location', locationIds: ['loc_b'] } }),
      beatBase({ id: 2 }),
      beatBase({ id: 3, type: 'RESOLUTION' }),
    ]);
    const state = baseState({
      currentBeatId: 1,
      visitedLocations: ['loc_a', 'loc_b'],
      stuckTurns: 4,
    });
    const result = maybeAdvanceBeat(state, skeleton);
    expect(result.advanced).toBe(true);
    expect(result.state.currentBeatId).toBe(2);
    expect(result.state.stuckTurns).toBe(0);
    expect(result.completionEvent).toEqual({ type: 'beatCompleted', beatId: 1 });
    expect(result.endedEvent).toBeUndefined();
  });

  it('emits adventureEnded when satisfying the last beat', () => {
    const skeleton = skel([
      beatBase({ id: 1, completion: { kind: 'visited-location', locationIds: ['loc_b'] } }),
    ]);
    const state = baseState({ currentBeatId: 1, visitedLocations: ['loc_a', 'loc_b'] });
    const result = maybeAdvanceBeat(state, skeleton);
    expect(result.advanced).toBe(true);
    expect(result.endedEvent).toEqual({
      type: 'adventureEnded',
      outcome: 'won',
      finalNarration: { de: 'gewonnen', en: 'won' },
    });
  });

  it('does NOT advance combat beats (counter owns that)', () => {
    const skeleton = skel([
      combatBeat({ id: 1, completion: { kind: 'combat-won', opponentNpcId: 'npc_goblin' } }),
      beatBase({ id: 2 }),
    ]);
    const state = baseState({
      currentBeatId: 1,
      npcStatuses: { npc_goblin: 'defeated' },
    });
    const result = maybeAdvanceBeat(state, skeleton);
    expect(result.advanced).toBe(false);
  });

  it('blocks when activeRecoveryAugmentedCompletion is not satisfied', () => {
    const skeleton = skel([
      beatBase({ id: 1, completion: { kind: 'visited-location', locationIds: ['loc_b'] } }),
      beatBase({ id: 2 }),
    ]);
    const state = baseState({
      currentBeatId: 1,
      visitedLocations: ['loc_a', 'loc_b'],
      activeRecoveryAugmentedCompletion: {
        kind: 'has-item',
        itemIds: ['amulet_of_pity'],
      },
    });
    const result = maybeAdvanceBeat(state, skeleton);
    expect(result.advanced).toBe(false);
  });

  it('advances when both base AND augmentedCompletion are satisfied', () => {
    const skeleton = skel([
      beatBase({ id: 1, completion: { kind: 'visited-location', locationIds: ['loc_b'] } }),
      beatBase({ id: 2 }),
    ]);
    const state = baseState({
      currentBeatId: 1,
      visitedLocations: ['loc_a', 'loc_b'],
      inventory: ['amulet_of_pity'],
      activeRecoveryAugmentedCompletion: {
        kind: 'has-item',
        itemIds: ['amulet_of_pity'],
      },
    });
    const result = maybeAdvanceBeat(state, skeleton);
    expect(result.advanced).toBe(true);
    expect(result.state.currentBeatId).toBe(2);
  });
});
