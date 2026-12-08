/**
 * Walkthrough Engine — computeNextHint + computeFullWalkthrough.
 *
 * Tests the deterministic hint generator that powers the in-game lamp button
 * AND the stuck-counter reset in turnEngine. Also tests the build-time
 * walkthrough which doubles as a solvability proof.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  computeNextHint,
  computeFullWalkthrough,
  planMovedForward,
} from '@/lib/services/adventure/walkthroughEngine';
import { postProcessSkeleton } from '@/lib/services/adventure/skeletonPostProcessor';
import type {
  AdventureBeat,
  AdventureSessionState,
  AdventureSkeleton,
  CombatBeat,
  Interactable,
  KnowledgeFact,
  TurnEvent,
} from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';

// ============================================================================
// Builders
// ============================================================================

const fact = (id: string): KnowledgeFact => ({
  id,
  summary: { de: id },
  gainedAt: new Date().toISOString(),
});

const beat = (id: number, overrides: Partial<AdventureBeat> = {}): AdventureBeat => ({
  id,
  type: 'OBSTACLE',
  title: { de: `B${id}` },
  summary: { de: '...' },
  completionCriteria: 'done',
  completion: { kind: 'all-of', triggers: [] },
  ...overrides,
});

const combatBeat = (id: number, opp: string, requiredSuccesses = 2): CombatBeat => ({
  ...(beat(id) as Omit<CombatBeat, 'type' | 'opponentNpcId' | 'requiredSuccesses' | 'maxAttempts' | 'difficulty'>),
  type: 'COMBAT',
  opponentNpcId: opp,
  requiredSuccesses,
  maxAttempts: 5,
  difficulty: 'medium',
  // Canonical combat completion — overrides beat()'s default vacuous all-of.
  completion: { kind: 'combat-won', opponentNpcId: opp },
});

const interactable = (
  id: string,
  overrides: Partial<Interactable> = {},
): Interactable => ({
  id,
  name: { de: id },
  look: { text: { de: '...' } },
  tier: 'chain',
  defaultGateMessage: { de: '...' },
  ...overrides,
});

/**
 * Test helper: a minimal interactable that exposes one or more items as
 * `[[itemId|displayText]]` markers in its look text. Needed because the
 * runtime solver (post-2026-05-21) gates TAKE-Sources by marker
 * presence — items in a location without any marker are treated as
 * UI-unreachable. Use this in any test that expects TAKE to surface.
 */
const itemPile = (
  itemIds: string[],
  id: string = 'ix_pile',
): Interactable => interactable(id, {
  look: {
    text: {
      de: itemIds.map((iid) => `[[${iid}|${iid}]]`).join(' '),
    },
  },
});

const baseSkeleton = (overrides: Partial<AdventureSkeleton> = {}): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [beat(1, { type: 'HOOK' }), beat(2, { type: 'RESOLUTION' })],
  npcs: [],
  locations: [
    {
      id: 'loc_a',
      name: { de: 'A' },
      description: { de: '...' },
      npcIds: [],
      connectionIds: [],
      interactables: [],
      biome: 'plains',
    },
  ],
  items: [],
  startBeatId: 1,
  startLocationId: 'loc_a',
  winCondition: { de: 'w' },
  failCondition: { de: 'l' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: { name: { de: 'P' }, look: { text: { de: '...' } } },
  ...overrides,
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
  sfxEnabled: false,
  currentMood: 'peaceful',
  ...overrides,
});

// ============================================================================
// computeNextHint — has-item trigger
// ============================================================================

describe('computeNextHint — has-item', () => {
  it('suggests TAKE when item lies on the floor here', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [itemPile(['key'])],
          biome: 'plains',
        },
      ],
      items: [
        { id: 'key', name: { de: 'Schlüssel' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['key'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(sk, state());
    expect(hint).not.toBeNull();
    expect(hint!.action).toMatchObject({ verb: 'TAKE', targetId: 'key' });
    expect(hint!.whyBlocked.kind).toBe('missing-item');
  });

  it('suggests GO_TO when item lies in another location', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_b'],
          interactables: [],
          biome: 'plains',
        },
        {
          id: 'loc_b',
          name: { de: 'B' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [itemPile(['key'])],
          biome: 'plains',
        },
      ],
      items: [
        { id: 'key', name: { de: 'Schlüssel' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_b' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['key'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(sk, state());
    expect(hint!.action).toMatchObject({ verb: 'GO_TO', targetId: 'loc_b' });
  });

  it('suggests TALK when item is held by an NPC in the same location', () => {
    const sk = baseSkeleton({
      npcs: [{ id: 'merchant', name: { de: 'H' }, role: { de: '' }, dialogueHints: { de: '' }, initialStatus: 'neutral' }],
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: ['merchant'],
          connectionIds: [],
          interactables: [],
          biome: 'plains',
        },
      ],
      items: [
        { id: 'gold', name: { de: 'Gold' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'npc:merchant' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['gold'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(sk, state());
    expect(hint!.action).toMatchObject({ verb: 'TALK', targetId: 'merchant' });
  });

  it('suggests USE with item when item is in inventory and a useCombination delivers it', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          biome: 'plains',
          interactables: [
            interactable('altar', {
              useCombinations: {
                gem: { events: [{ type: 'inventoryAdd', itemId: 'reward' }] },
              },
            }),
          ],
        },
      ],
      items: [
        { id: 'gem', name: { de: 'Gem' }, description: { de: '' }, purpose: 'optional', pickupable: true, initialLocation: 'loc_a' },
        { id: 'reward', name: { de: 'Belohnung' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['reward'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    // Pre-step: player already has gem
    const hint = computeNextHint(sk, state({ inventory: ['gem'] }));
    // Either USE altar with gem (preferred), or TAKE reward (fallback).
    // TAKE reward is also valid since reward is in loc_a.
    expect(hint).not.toBeNull();
    expect(['USE', 'TAKE']).toContain(hint!.action.verb);
  });
});

// ============================================================================
// computeNextHint — npc-status / has-knowledge
// ============================================================================

describe('computeNextHint — npc-status', () => {
  it('suggests DARE on interactable when its onSuccess sets npc friendly', () => {
    const sk = baseSkeleton({
      npcs: [{ id: 'rudi', name: { de: 'Rudi' }, role: { de: '' }, dialogueHints: { de: '' }, initialStatus: 'hostile' }],
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: ['rudi'],
          connectionIds: [],
          biome: 'plains',
          interactables: [
            interactable('rudis_schlund', {
              dare: {
                kind: 'dice',
                difficulty: 'medium',
                onSuccess: { events: [{ type: 'npcStatusChange', npcId: 'rudi', status: 'friendly' }] },
                onPartial: { events: [] },
                onFail: { events: [] },
                recoveryOnFail: { activatesInteractableIds: [] },
              },
            }),
          ],
        },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'npc-status', npcId: 'rudi', status: 'friendly' } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(sk, state({ npcStatuses: { rudi: 'hostile' } }));
    expect(hint).not.toBeNull();
    expect(hint!.action).toMatchObject({ verb: 'DARE', targetId: 'rudis_schlund' });
    expect(hint!.whyBlocked.kind).toBe('missing-npc-status');
  });

  it('prefers safe USE over DARE when both deliver the same npc-status', () => {
    const sk = baseSkeleton({
      npcs: [{ id: 'rudi', name: { de: 'Rudi' }, role: { de: '' }, dialogueHints: { de: '' }, initialStatus: 'hostile' }],
      items: [
        { id: 'tuning_fork', name: { de: 'Stimmgabel' }, description: { de: '' }, purpose: 'optional', pickupable: true, initialLocation: 'loc_a' },
      ],
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: ['rudi'],
          connectionIds: [],
          biome: 'plains',
          interactables: [
            interactable('rudis_schlund', {
              useCombinations: {
                tuning_fork: { events: [{ type: 'npcStatusChange', npcId: 'rudi', status: 'friendly' }] },
              },
              dare: {
                kind: 'dice',
                difficulty: 'medium',
                onSuccess: { events: [{ type: 'npcStatusChange', npcId: 'rudi', status: 'friendly' }] },
                onPartial: { events: [] },
                onFail: { events: [] },
                recoveryOnFail: { activatesInteractableIds: [] },
              },
            }),
          ],
        },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'npc-status', npcId: 'rudi', status: 'friendly' } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(
      sk,
      state({ inventory: ['tuning_fork'], npcStatuses: { rudi: 'hostile' } }),
    );
    // Should prefer the safe USE (canned event) over the DARE.
    expect(hint!.action).toMatchObject({ verb: 'USE', secondaryTargetId: 'tuning_fork' });
  });
});

// ============================================================================
// computeNextHint — combat beats
// ============================================================================

describe('computeNextHint — combat', () => {
  it('emits DARE on opponent when current beat is COMBAT', () => {
    const sk = baseSkeleton({
      npcs: [{ id: 'dragon', name: { de: 'Drache' }, role: { de: '' }, dialogueHints: { de: '' }, initialStatus: 'hostile' }],
      beats: [combatBeat(1, 'dragon'), beat(2, { type: 'RESOLUTION' })],
    });
    const hint = computeNextHint(sk, state({ currentBeatId: 1 }));
    expect(hint).not.toBeNull();
    expect(hint!.action).toMatchObject({ verb: 'DARE', targetId: 'dragon' });
    expect(hint!.whyBlocked.kind).toBe('combat-pending');
  });

  it('returns null when combat is lost (max attempts reached)', () => {
    const sk = baseSkeleton({
      npcs: [{ id: 'dragon', name: { de: 'Drache' }, role: { de: '' }, dialogueHints: { de: '' }, initialStatus: 'hostile' }],
      beats: [combatBeat(1, 'dragon', 2), beat(2, { type: 'RESOLUTION' })],
    });
    const lostState = state({
      currentBeatId: 1,
      beatProgress: { 1: { successes: 1, attempts: 5, startedAt: '' } },
    });
    expect(computeNextHint(sk, lostState)).toBeNull();
  });
});

// ============================================================================
// TAKE-Marker-Reachability — Emily Tee regression
// ============================================================================
//
// Items with `pickupable: true` and a literal location are only clickable
// in the UI when the LLM has set a `[[itemId|…]]` hotspot marker in some
// narration of that location. Items without such a marker are unreachable
// (the Adventure UI does not render loose items as chips). The solver
// must NOT propose TAKE for such items — it would dead-end the player.
describe('computeNextHint — TAKE Marker-Reachability gate', () => {
  it('skips an unmarked pickupable item and falls through to an alternate source', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_b'],
          biome: 'plains',
          interactables: [
            interactable('teekanne', {
              look: { text: { de: 'Dampf steigt auf.' } },
            }),
          ],
        },
        {
          id: 'loc_b',
          name: { de: 'B' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_a'],
          biome: 'plains',
          interactables: [
            interactable('mathe_blatt', {
              dare: {
                kind: 'dice',
                difficulty: 'easy',
                onSuccess: {
                  events: [
                    { type: 'knowledgeGained', factId: 'fact_a', summary: { de: 'A' } },
                  ],
                  narration: { de: '...' },
                },
                onPartial: { events: [], narration: { de: '...' } },
                onFail: { events: [], narration: { de: '...' } },
                recoveryOnFail: { activatesInteractableIds: [] },
              },
            }),
          ],
        },
      ],
      items: [
        // Tee in loc_a, pickupable, BUT no [[item_tea|…]]-marker anywhere
        // in loc_a's narration. → UI-unreachable.
        { id: 'item_tea', name: { de: 'Tee' }, description: { de: '' }, purpose: 'optional', pickupable: true, initialLocation: 'loc_a' },
      ],
      beats: [
        // Beat 1 wants fact_a. Tea+ix combo would give it via USE in some
        // distant interactable — but that path is dead because tea is
        // unreachable. Solver MUST pick the DARE in loc_b instead.
        beat(1, { type: 'HOOK', completion: { kind: 'has-knowledge', factIds: ['fact_a'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(sk, state({ currentLocationId: 'loc_a' }));
    expect(hint).not.toBeNull();
    // Should NOT suggest TAKE on the orphan tea.
    expect(hint!.action.verb).not.toBe('TAKE');
    // Should suggest GO_TO loc_b (towards mathe_blatt DARE).
    expect(hint!.action.verb).toBe('GO_TO');
    expect(hint!.action.targetId).toBe('loc_b');
  });

  it('accepts a pickupable item when its location has the matching marker', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          biome: 'plains',
          interactables: [
            interactable('teekanne', {
              look: { text: { de: 'Daneben dampft [[item_tea|der Tee]] in einer Tasse.' } },
            }),
          ],
        },
      ],
      items: [
        { id: 'item_tea', name: { de: 'Tee' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_tea'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const hint = computeNextHint(sk, state());
    expect(hint).not.toBeNull();
    expect(hint!.action.verb).toBe('TAKE');
    expect(hint!.action.targetId).toBe('item_tea');
  });
});

// ============================================================================
// Determinism
// ============================================================================

describe('computeNextHint — determinism', () => {
  it('same state → exact same HintStep across two calls', () => {
    const sk = baseSkeleton({
      items: [
        { id: 'a', name: { de: 'a' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
        { id: 'b', name: { de: 'b' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['a', 'b'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const h1 = computeNextHint(sk, state());
    const h2 = computeNextHint(sk, state());
    expect(h1).toEqual(h2);
  });
});

// ============================================================================
// computeFullWalkthrough
// ============================================================================

describe('computeFullWalkthrough', () => {
  it('produces a non-empty walkthrough for a simple solvable adventure', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [itemPile(['key'])],
          biome: 'plains',
        },
      ],
      items: [
        { id: 'key', name: { de: 'Schlüssel' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['key'] } }),
        beat(2, { type: 'RESOLUTION', completion: { kind: 'has-item', itemIds: ['key'] } }),
      ],
    });
    const wt = computeFullWalkthrough(sk);
    expect(wt).not.toBeNull();
    expect(wt!.length).toBeGreaterThan(0);
    expect(wt![0].action.verb).toBe('TAKE');
  });

  it('returns null when start item is in unreachable location', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [],
          biome: 'plains',
        },
        {
          // Disconnected island — not reachable from loc_a.
          id: 'loc_island',
          name: { de: 'Insel' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [],
          biome: 'water',
        },
      ],
      items: [
        { id: 'pearl', name: { de: 'Perle' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_island' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['pearl'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    expect(computeFullWalkthrough(sk)).toBeNull();
  });

  it('routes combat to opponent via multi-hop travel when player is not at opponent location', () => {
    // 4-location chain: a ↔ b ↔ c, opponent at c.
    const sk = baseSkeleton({
      npcs: [{ id: 'boss', name: { de: 'Boss' }, role: { de: '' }, dialogueHints: { de: '' }, initialStatus: 'hostile' }],
      locations: [
        { id: 'loc_a', name: { de: 'A' }, description: { de: '' }, npcIds: [], connectionIds: ['loc_b'], interactables: [], biome: 'plains' },
        { id: 'loc_b', name: { de: 'B' }, description: { de: '' }, npcIds: [], connectionIds: ['loc_a', 'loc_c'], interactables: [], biome: 'plains' },
        { id: 'loc_c', name: { de: 'C' }, description: { de: '' }, npcIds: ['boss'], connectionIds: ['loc_b'], interactables: [], biome: 'mountain' },
      ],
      beats: [combatBeat(1, 'boss'), beat(2, { type: 'RESOLUTION' })],
    });
    const wt = computeFullWalkthrough(sk);
    expect(wt).not.toBeNull();
    // Expect: GO_TO loc_b → GO_TO loc_c → DARE boss → DARE boss (2 successes)
    expect(wt!.length).toBeGreaterThan(0);
    // First step must be GO_TO (player at loc_a, boss at loc_c — needs travel).
    expect(wt![0].action.verb).toBe('GO_TO');
    expect(wt![0].action.targetId).toBe('loc_b');
    // Walkthrough eventually issues DARE on boss.
    expect(wt!.some((s) => s.action.verb === 'DARE' && s.action.targetId === 'boss')).toBe(true);
  });

  it('auto-advances a HOOK beat that is already satisfied at session-init (visited-location: [startLocationId])', () => {
    // Common shape: Beat 1 = visited-location of the start location → trigger
    // satisfied on init because createInitialSessionState seeds visitedLocations.
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [itemPile(['gem'])],
          biome: 'plains',
        },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'visited-location', locationIds: ['loc_a'] } }),
        beat(2, { type: 'RESOLUTION', completion: { kind: 'has-item', itemIds: ['gem'] } }),
      ],
      items: [
        { id: 'gem', name: { de: 'Gem' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
      ],
    });
    const wt = computeFullWalkthrough(sk);
    expect(wt).not.toBeNull();
    // First hint should NOT be a hint about Beat 1 — Beat 1 is auto-advanced.
    // It should be TAKE gem (for Beat 2).
    expect(wt![0].action).toMatchObject({ verb: 'TAKE', targetId: 'gem' });
  });

  it('handles a multi-step solve: GO_TO → TAKE → USE → win', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_b'],
          biome: 'plains',
          interactables: [
            interactable('door', {
              useCombinations: {
                key: { events: [{ type: 'knowledgeGained', factId: 'opened_door', summary: { de: '' } }] },
              },
            }),
          ],
        },
        {
          id: 'loc_b',
          name: { de: 'B' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          biome: 'plains',
          interactables: [itemPile(['key'])],
        },
      ],
      items: [
        { id: 'key', name: { de: 'Schlüssel' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_b' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-knowledge', factIds: ['opened_door'] } }),
        beat(2, { type: 'RESOLUTION', completion: { kind: 'has-knowledge', factIds: ['opened_door'] } }),
      ],
    });
    const wt = computeFullWalkthrough(sk);
    expect(wt).not.toBeNull();
    // Should be: GO_TO loc_b, TAKE key, GO_TO loc_a, USE key on door, (advance)
    const verbs = wt!.map((s) => s.action.verb);
    expect(verbs).toContain('GO_TO');
    expect(verbs).toContain('TAKE');
    expect(verbs).toContain('USE');
  });
});

// ============================================================================
// planMovedForward — stuck-reset heuristic
// ============================================================================

describe('planMovedForward', () => {
  const mkHint = (verb: 'TAKE' | 'GO_TO' | 'USE', targetId: string, beatId = 1) => ({
    action: { verb, targetId } as { verb: 'TAKE' | 'GO_TO' | 'USE'; targetId: string },
    concrete: { de: '' },
    spoiler: { de: '' },
    whyBlocked: { kind: 'missing-item' as const, targetId },
    beatId,
  });

  it('true when adventure became won (planAfter null and was non-null before)', () => {
    expect(planMovedForward(mkHint('TAKE', 'k'), null, [])).toBe(true);
  });

  it('false when both plans are identical and no relevant events fired', () => {
    const h = mkHint('TAKE', 'k');
    expect(planMovedForward(h, h, [])).toBe(false);
  });

  it('true when plan changed AND an inventoryAdd event fired', () => {
    const before = mkHint('TAKE', 'k');
    const after = mkHint('USE', 'door');
    const events: TurnEvent[] = [{ type: 'inventoryAdd', itemId: 'k' }];
    expect(planMovedForward(before, after, events)).toBe(true);
  });

  it('false when no inventoryAdd/knowledge/locationChange event, even if plan changed', () => {
    const before = mkHint('TAKE', 'k');
    const after = mkHint('USE', 'door');
    const events: TurnEvent[] = [{ type: 'moodChange', mood: 'tense' }];
    expect(planMovedForward(before, after, events)).toBe(false);
  });

  it('true on combatProgress with successDelta > 0', () => {
    const before = mkHint('TAKE', 'k');
    const after = mkHint('USE', 'door');
    const events: TurnEvent[] = [{ type: 'combatProgress', beatId: 1, successDelta: 1 }];
    expect(planMovedForward(before, after, events)).toBe(true);
  });

  it('false on combatProgress with successDelta = 0', () => {
    const before = mkHint('TAKE', 'k');
    const after = mkHint('USE', 'door');
    const events: TurnEvent[] = [{ type: 'combatProgress', beatId: 1, attemptDelta: 1 }];
    expect(planMovedForward(before, after, events)).toBe(false);
  });

  it('uses fact knowledge as progress signal', () => {
    const before = mkHint('TAKE', 'k');
    const after = mkHint('USE', 'door');
    const events: TurnEvent[] = [{ type: 'knowledgeGained', factId: 'f1', summary: { de: '' } }];
    expect(planMovedForward(before, after, events)).toBe(true);
  });

  it('uses npcStatusChange + plan change as progress signal', () => {
    const before = mkHint('TAKE', 'k');
    const after = mkHint('USE', 'door');
    const events: TurnEvent[] = [{ type: 'npcStatusChange', npcId: 'rudi', status: 'friendly' }];
    expect(planMovedForward(before, after, events)).toBe(true);
  });
});

// ============================================================================
// Regression: Self-DARE triggerCondition bypass
// ============================================================================
//
// Reproduces the 2026-05-21 Emily-Adventure case: two ActionSources deliver
// the same fact — an interactable.dare in another location AND a
// playerSelf.dare gated to a future beat via triggerCondition.currentBeatId.
// Pre-fix the solver picked the Self-DARE (locationId='__any__' looked
// "immediately executable"), but turnEngine's pickMatchingTrigger rejected
// it silently with the generic "Du sammelst dich" fallback — dead-end hint.
//
// Post-fix: triggerCondition.currentBeatId mismatches are filtered out at
// the source-list level, so the solver falls through to the IX-DARE and
// returns GO_TO toward its location.
describe('regression — triggerCondition gates Self-DARE out of source list', () => {
  it('prefers GO_TO toward interactable DARE when Self-DARE is beat-gated', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_b'],
          interactables: [],
          biome: 'plains',
        },
        {
          id: 'loc_b',
          name: { de: 'B' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_a'],
          biome: 'plains',
          interactables: [
            interactable('ix_test', {
              dare: {
                kind: 'dice',
                difficulty: 'easy',
                onSuccess: {
                  events: [
                    { type: 'knowledgeGained', factId: 'fact_a', summary: { de: 'A' } },
                  ],
                  narration: { de: '...' },
                },
                onPartial: { events: [], narration: { de: '...' } },
                onFail: { events: [], narration: { de: '...' } },
                recoveryOnFail: { activatesInteractableIds: [] },
              },
            }),
          ],
        },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-knowledge', factIds: ['fact_a'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
      playerSelf: {
        name: { de: 'P' },
        look: { text: { de: '...' } },
        dares: [
          {
            id: 'self_dare',
            kind: 'dice',
            difficulty: 'easy',
            triggerCondition: { currentBeatId: 2 },
            onSuccess: {
              events: [
                { type: 'knowledgeGained', factId: 'fact_a', summary: { de: 'A' } },
              ],
              narration: { de: '...' },
            },
            onPartial: { events: [], narration: { de: '...' } },
            onFail: { events: [], narration: { de: '...' } },
            recoveryOnFail: { activatesInteractableIds: [] },
          },
        ],
      },
    });
    // Player is on Beat 1 in loc_a. The Self-DARE is gated to Beat 2 and
    // must be ignored; the IX-DARE in loc_b is the only viable source.
    const hint = computeNextHint(sk, state());
    expect(hint).not.toBeNull();
    expect(hint!.action.verb).toBe('GO_TO');
    expect(hint!.action.targetId).toBe('loc_b');
  });

  it('returns null when ALL sources are beat-gated to a future beat', () => {
    const sk = baseSkeleton({
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-knowledge', factIds: ['fact_a'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
      playerSelf: {
        name: { de: 'P' },
        look: { text: { de: '...' } },
        dares: [
          {
            id: 'self_dare',
            kind: 'dice',
            difficulty: 'easy',
            triggerCondition: { currentBeatId: 2 },
            onSuccess: {
              events: [
                { type: 'knowledgeGained', factId: 'fact_a', summary: { de: 'A' } },
              ],
              narration: { de: '...' },
            },
            onPartial: { events: [], narration: { de: '...' } },
            onFail: { events: [], narration: { de: '...' } },
            recoveryOnFail: { activatesInteractableIds: [] },
          },
        ],
      },
    });
    const hint = computeNextHint(sk, state());
    expect(hint).toBeNull();
  });

  it('resolves requiredKnowledge prereq recursively before suggesting the Self-DARE', () => {
    // Self-DARE for fact_b needs fact_a first (requiredKnowledge).
    // fact_a is delivered by another talkSeed without conditions.
    // Expected: hint suggests TALK→self for fact_a, NOT DARE→self for fact_b.
    const sk = baseSkeleton({
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-knowledge', factIds: ['fact_b'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
      playerSelf: {
        name: { de: 'P' },
        look: { text: { de: '...' } },
        talkSeeds: [
          {
            id: 'seed_a',
            response: { de: '...' },
            revealsKnowledge: { id: 'fact_a', summary: { de: 'A' }, gainedAt: '' },
          },
        ],
        dares: [
          {
            id: 'self_dare',
            kind: 'dice',
            difficulty: 'easy',
            triggerCondition: { requiredKnowledge: ['fact_a'] },
            onSuccess: {
              events: [
                { type: 'knowledgeGained', factId: 'fact_b', summary: { de: 'B' } },
              ],
              narration: { de: '...' },
            },
            onPartial: { events: [], narration: { de: '...' } },
            onFail: { events: [], narration: { de: '...' } },
            recoveryOnFail: { activatesInteractableIds: [] },
          },
        ],
      },
    });
    const hint = computeNextHint(sk, state());
    expect(hint).not.toBeNull();
    expect(hint!.action.verb).toBe('TALK');
    expect(hint!.action.targetId).toBe(PLAYER_SELF_TARGET_ID);
  });
});

// ============================================================================
// Regression: validator/walkthrough drift on the asymmetric-connections fixture
// ============================================================================
//
// Reproduces the 2026-05-19 AdventureBuildPipeline failure ("Skeleton claims
// solvable but walkthrough engine cannot find a winning sequence — validator/
// walkthrough drift"). Root cause: the build-map LLM produced an asymmetric
// connection list — `loc_dachsbau_nebenan` references `loc_ausgang_am_stumpf`,
// but `loc_ausgang_am_stumpf` does not list dachsbau in its `connectionIds`.
//
// Validator + walkthrough planner treat the graph as undirected (symmetric BFS
// with reverse-edge scan), but eventApplier rejects `locationChange` events
// when the source location does not list the target in connectionIds.
// The planner suggests "GO_TO dachsbau", the engine drops it, state freezes,
// the planner re-proposes the same step → infinite loop → null walkthrough.
//
// The fix lives in skeletonPostProcessor's `symmetriseConnections` pass; this
// test verifies that the walkthrough succeeds AFTER post-processing.
describe('regression — SELF-CAPABLE gated-opponent fixture', () => {
  // The 2026-05-20 E2E live-LLM failure produced a skeleton where
  // grimmiger_dachs (combat-beat-4 opponent) lived in loc_dachsbau with
  // requiredBeatId=5 — arena unreachable at the combat beat. Validator
  // accepted it (max-gate reachability holds), walkthrough returned null.
  // After fixes:
  //   - postProcessSkeleton.ungateCombatArenas() drops the gate to 4
  //   - skeletonValidator flags combat-opponent-unreachable as fallback
  const fixturePath = resolve(
    __dirname,
    'fixtures/self-capable-walkthrough-drift.json',
  );
  const rawSkeleton = JSON.parse(
    readFileSync(fixturePath, 'utf-8'),
  ) as AdventureSkeleton;

  it('post-processor lowers the opponent-location gate to the combat beat', () => {
    const { skeleton: fixed, fixes } = postProcessSkeleton(rawSkeleton);
    expect(fixes).toContainEqual(
      expect.objectContaining({
        kind: 'combat-arena-ungated',
        opponentNpcId: 'grimmiger_dachs',
        locationId: 'loc_dachsbau',
        fromGate: 5,
        toGate: 4,
      }),
    );
    const dachsbau = fixed.locations.find((l) => l.id === 'loc_dachsbau')!;
    expect(dachsbau.requiredBeatId).toBe(4);
  });

  it('post-processed skeleton now solves end-to-end', () => {
    const fixed = postProcessSkeleton(rawSkeleton).skeleton;
    const wt = computeFullWalkthrough(fixed);
    expect(wt).not.toBeNull();
    expect(wt!.length).toBeGreaterThan(0);
  });
});

describe('regression — asymmetric-connections fixture', () => {
  const fixturePath = resolve(
    __dirname,
    'fixtures/asymmetric-connections-skeleton.json',
  );
  const rawSkeleton = JSON.parse(
    readFileSync(fixturePath, 'utf-8'),
  ) as AdventureSkeleton;

  it('fixture preserves the original asymmetric edge (sanity check)', () => {
    // Documents the precise data shape that caused the 2026-05-19 build
    // failure: loc_dachsbau_nebenan → loc_ausgang_am_stumpf exists, but
    // the reverse is missing. If a future commit accidentally rewrites
    // the fixture to be symmetric, the rest of these regression tests
    // would test the wrong thing.
    const dachsbau = rawSkeleton.locations.find((l) => l.id === 'loc_dachsbau_nebenan')!;
    const ausgang = rawSkeleton.locations.find((l) => l.id === 'loc_ausgang_am_stumpf')!;
    expect(dachsbau.connectionIds).toContain('loc_ausgang_am_stumpf');
    expect(ausgang.connectionIds).not.toContain('loc_dachsbau_nebenan');
  });

  it('raw fixture is NO LONGER solvable without post-processor (TAKE-Marker-strict gate)', () => {
    // History:
    //   - Original failure (asymmetric edges):     computeFullWalkthrough → null
    //   - After eventApplier reverse-edge accept:  raw fixture solved on its own
    //   - 2026-05-22 TAKE-Marker-strict gate:      raw fixture solves null again
    //     because items in this fixture have no `[[itemId|…]]` markers in
    //     their initialLocation's look.text (LLM relied on useCombo-only
    //     markers, the old lax pre-pickup tolerance). The post-processor's
    //     `injectOrphanItemMarkers` is now required to make the skeleton
    //     UI-reachable.
    //
    // This assertion locks in that contract: raw skeletons WITHOUT
    // post-processor are expected to fail solvability when items lack
    // look.text markers. The next test ("post-processed fixture also
    // solves") covers the canonical pipeline path.
    const wt = computeFullWalkthrough(rawSkeleton);
    expect(wt).toBeNull();
  });

  it('post-processed fixture also solves (canonical pipeline path)', () => {
    const fixed = postProcessSkeleton(rawSkeleton).skeleton;
    const wt = computeFullWalkthrough(fixed);
    expect(wt).not.toBeNull();
    expect(wt!.length).toBeGreaterThan(0);
    expect(wt!.length).toBeLessThanOrEqual(50);
  });
});

// ============================================================================
// computeNextHint — defensive auto-advance (state-drift recovery)
// ============================================================================

describe('computeNextHint — defensive auto-advance', () => {
  it('recurses through a satisfied-but-not-advanced beat to hint for the NEXT beat', () => {
    // Simulates the historical /move-bug shape: state.currentBeatId stuck at 1,
    // but Beat 1's `visited-location` trigger is already satisfied. Without
    // the defensive layer, computeNextHint returned null ⇒ UI: dead-end.
    // Now it should auto-advance locally and return the Beat-2 hint.
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_b'],
          interactables: [],
          biome: 'plains',
        },
        {
          id: 'loc_b',
          name: { de: 'B' },
          description: { de: '' },
          npcIds: [],
          connectionIds: ['loc_a'],
          interactables: [itemPile(['gem'])],
          biome: 'plains',
        },
      ],
      items: [
        { id: 'gem', name: { de: 'Edelstein' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_b' },
      ],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'visited-location', locationIds: ['loc_b'] } }),
        beat(2, { type: 'RESOLUTION', completion: { kind: 'has-item', itemIds: ['gem'] } }),
      ],
    });
    // Drift state: player IS in loc_b (Beat 1 satisfied) but currentBeatId
    // wasn't advanced — exactly the user's stuck-session shape.
    const driftState = state({
      currentBeatId: 1,
      currentLocationId: 'loc_b',
      visitedLocations: ['loc_a', 'loc_b'],
    });
    const hint = computeNextHint(sk, driftState);
    expect(hint).not.toBeNull();
    // Should hint for Beat 2 (TAKE gem), not return null.
    expect(hint!.action).toMatchObject({ verb: 'TAKE', targetId: 'gem' });
  });

  it('returns null (not infinite recursion) when the satisfied beat is the LAST beat', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '' },
          npcIds: [],
          connectionIds: [],
          interactables: [],
          biome: 'plains',
        },
      ],
      beats: [
        beat(1, { type: 'RESOLUTION', completion: { kind: 'visited-location', locationIds: ['loc_a'] } }),
      ],
    });
    // Player is at loc_a → trigger satisfied. Only one beat → adventure won.
    const wonState = state({ currentBeatId: 1, visitedLocations: ['loc_a'] });
    const hint = computeNextHint(sk, wonState);
    expect(hint).toBeNull();
  });
});

// avoid unused import lint
void fact;
