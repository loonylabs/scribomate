/**
 * skeletonValidator — deterministic solvability checks.
 */
import { describe, it, expect } from 'vitest';
import {
  validateSkeleton as validateSkeletonRaw,
  reachableLocations,
  phaseForDeadlock,
  deepestPhaseToRetry,
  type SkeletonDeadlock,
} from '@/lib/services/adventure/skeletonValidator';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import type {
  AdventureSkeleton,
  AdventureBeat,
  AdventureLocation,
  AdventureItem,
  AdventureNPC,
  CombatBeat,
} from '@/shared/types/adventure.types';

// Permissive default targets so existing skeletonValidator tests can stay
// focused on the pre-sizing rules they were written for (orphan-NPC,
// reachability, item-gate, NPC-name collision, etc.). The new sizing
// floors are exercised by the dedicated `describe('sizing floors')` block
// below with explicit targets.
const LAX_TARGETS: BuildTargets = {
  actionBudget: 0,
  beatCount: 0,
  minLocations: 1,
  minChainHotspots: 0,
  minUseCombos: 0,
  actionsPerBeat: 0,
};

const validateSkeleton = (s: AdventureSkeleton, t: BuildTargets = LAX_TARGETS) =>
  validateSkeletonRaw(s, t);

// ============================================================================
// Builders — keep tests readable
// ============================================================================

const beat = (id: number, overrides: Partial<AdventureBeat> = {}): AdventureBeat => ({
  id,
  type: 'OBSTACLE',
  title: { de: `Beat ${id}`, en: `Beat ${id}` },
  summary: { de: '...', en: '...' },
  completionCriteria: 'done',
  // Default completion is depth-2 + always-reachable, so existing tests
  // that don't care about beat-depth (rules 1-6) keep passing under the
  // new beat-too-shallow check. Tests that DO care about depth override
  // `completion` explicitly.
  completion: {
    kind: 'all-of',
    triggers: [
      { kind: 'visited-location', locationIds: ['loc_start'] },
      { kind: 'visited-location', locationIds: ['loc_start'] },
    ],
  },
  ...overrides,
});

const combat = (id: number, overrides: Partial<CombatBeat> = {}): CombatBeat => ({
  ...(beat(id) as Omit<CombatBeat, 'type' | 'opponentNpcId' | 'requiredSuccesses' | 'maxAttempts' | 'difficulty'>),
  type: 'COMBAT',
  opponentNpcId: 'npc_villain',
  requiredSuccesses: 2,
  maxAttempts: 5,
  difficulty: 'medium',
  ...overrides,
});

const loc = (
  id: string,
  overrides: Partial<AdventureLocation> = {},
): AdventureLocation => ({
  id,
  name: { de: id, en: id },
  description: { de: '...', en: '...' },
  npcIds: [],
  connectionIds: [],
  interactables: [],
  biome: 'plains',
  ...overrides,
});

const item = (id: string, overrides: Partial<AdventureItem> = {}): AdventureItem => ({
  id,
  name: { de: id, en: id },
  description: { de: '...', en: '...' },
  purpose: 'critical',
  pickupable: true,
  initialLocation: 'loc_start',
  ...overrides,
});

const npc = (id: string, overrides: Partial<AdventureNPC> = {}): AdventureNPC => ({
  id,
  name: { de: id, en: id },
  role: { de: 'role', en: 'role' },
  dialogueHints: { de: '...', en: '...' },
  initialStatus: 'friendly',
  ...overrides,
});

const skeleton = (overrides: Partial<AdventureSkeleton> = {}): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [beat(1, { type: 'HOOK' }), beat(2, { type: 'RESOLUTION' })],
  npcs: [],
  locations: [loc('loc_start')],
  items: [],
  startBeatId: 1,
  startLocationId: 'loc_start',
  winCondition: { de: 'win', en: 'win' },
  failCondition: { de: 'lose', en: 'lose' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: '', en: '' },
    look: { text: { de: '', en: '' } },
  },
  ...overrides,
});

// ============================================================================
// Tests
// ============================================================================

describe('validateSkeleton', () => {
  it('passes a minimal solvable skeleton', () => {
    const result = validateSkeleton(skeleton());
    expect(result.solvable).toBe(true);
    expect(result.deadlocks).toEqual([]);
  });

  // ----- Rule 5: orphan NPCs ------------------------------------------------

  it('flags an NPC not placed in any location', () => {
    const result = validateSkeleton(
      skeleton({ npcs: [npc('npc_ghost')] }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks).toContainEqual({ kind: 'orphan-npc', npcId: 'npc_ghost' });
  });

  it('does not flag an NPC placed in a location', () => {
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('npc_lina')],
        locations: [loc('loc_start', { npcIds: ['npc_lina'] })],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  // ----- Rule 2: reachability -----------------------------------------------

  it('flags an unreachable location (no connection from start)', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [loc('loc_start'), loc('loc_island')], // no edges
      }),
    );
    expect(result.deadlocks).toContainEqual({
      kind: 'unreachable-location',
      locationId: 'loc_island',
    });
  });

  it('treats connectionIds as bidirectional', () => {
    // start → B but B has empty connectionIds back — reachability still works
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', { connectionIds: ['loc_b'] }),
          loc('loc_b', { connectionIds: [] }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  // ----- Rule 6: item-in-gated-location -------------------------------------

  it('flags the chicken-and-egg item placement (the exact bug we just fixed)', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, { type: 'DISCOVERY' }),
          beat(3, { type: 'OBSTACLE' }),
        ],
        locations: [
          loc('loc_start', { connectionIds: ['loc_pfad'] }),
          loc('loc_pfad', { requiredBeatId: 3 }),
        ],
        items: [
          item('item_feder', {
            requiredForBeat: 3,
            initialLocation: 'loc_pfad',
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks).toContainEqual({
      kind: 'item-in-gated-location',
      itemId: 'item_feder',
      itemBeat: 3,
      locationId: 'loc_pfad',
      locationGate: 3,
    });
  });

  it('accepts item in gated location when item beat > gate', () => {
    // item needed for beat 5, location opens at beat 3 → OK (player has
    // 2 beats to grab it after gate opens, before they need it).
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, { type: 'DISCOVERY' }),
          beat(3, { type: 'OBSTACLE' }),
          beat(4, { type: 'HELP' }),
          beat(5, { type: 'RESOLUTION' }),
        ],
        locations: [
          loc('loc_start', { connectionIds: ['loc_chamber'] }),
          loc('loc_chamber', { requiredBeatId: 3 }),
        ],
        items: [
          item('item_key', {
            requiredForBeat: 5,
            initialLocation: 'loc_chamber',
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  // ----- Rule 1: start-item must be at start --------------------------------

  it('flags start-beat item placed at a non-start location', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', { connectionIds: ['loc_other'] }),
          loc('loc_other'),
        ],
        items: [
          item('item_notebook', {
            requiredForBeat: 1, // == startBeatId
            initialLocation: 'loc_other',
          }),
        ],
      }),
    );
    expect(result.deadlocks).toContainEqual({
      kind: 'start-item-misplaced',
      itemId: 'item_notebook',
      placedAt: 'loc_other',
    });
  });

  it('accepts start-beat item at the start location', () => {
    const result = validateSkeleton(
      skeleton({
        items: [
          item('item_notebook', {
            requiredForBeat: 1,
            initialLocation: 'loc_start',
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  it('accepts start-beat item carried by an NPC at the start location', () => {
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('npc_silver')],
        locations: [loc('loc_start', { npcIds: ['npc_silver'] })],
        items: [
          item('item_mask', {
            requiredForBeat: 1,
            initialLocation: 'npc:npc_silver',
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  // ----- Combat checks ------------------------------------------------------

  it('flags a combat beat with an unknown opponent NPC', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [beat(1, { type: 'HOOK' }), combat(2, { opponentNpcId: 'shadow_guardian' })],
        npcs: [], // shadow_guardian missing
      }),
    );
    expect(result.deadlocks).toContainEqual({
      kind: 'combat-opponent-missing',
      beatId: 2,
      opponentNpcId: 'shadow_guardian',
    });
  });

  it('flags a combat beat whose opponent lives in a location gated above the beat (gated-opponent drift)', () => {
    // Reproduces the 2026-05-20 SELF-CAPABLE walkthrough drift: the LLM
    // placed grimmiger_dachs in loc_dachsbau with requiredBeatId=5, but
    // beat 4 is the COMBAT against him. The opponent's location is locked
    // until beat 5 ⇒ player can never reach the COMBAT arena ⇒ walkthrough
    // returns null even though all other validator checks pass.
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, { type: 'DISCOVERY' }),
          beat(3, { type: 'OBSTACLE' }),
          combat(4, { opponentNpcId: 'npc_dragon' }),
          beat(5, { type: 'RESOLUTION' }),
        ],
        npcs: [npc('npc_dragon')],
        locations: [
          loc('loc_start', { connectionIds: ['loc_lair'] }),
          loc('loc_lair', {
            connectionIds: ['loc_start'],
            npcIds: ['npc_dragon'],
            requiredBeatId: 5, // ← gate opens AFTER the combat beat
          }),
        ],
      }),
    );
    expect(result.deadlocks).toContainEqual({
      kind: 'combat-opponent-unreachable',
      beatId: 4,
      opponentNpcId: 'npc_dragon',
      opponentLocation: 'loc_lair',
      locationGate: 5,
    });
  });

  it('accepts a combat beat whose opponent location gate matches the combat beat', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          combat(2, { opponentNpcId: 'npc_dragon' }),
        ],
        npcs: [npc('npc_dragon')],
        locations: [
          loc('loc_start', { connectionIds: ['loc_lair'] }),
          loc('loc_lair', {
            connectionIds: ['loc_start'],
            npcIds: ['npc_dragon'],
            requiredBeatId: 2, // ← gate opens AT the combat beat (legal)
          }),
        ],
      }),
    );
    expect(
      result.deadlocks.find((d) => d.kind === 'combat-opponent-unreachable'),
    ).toBeUndefined();
  });

  it('flags combat-beat requiredItems pointing at unknown item IDs', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          combat(2, {
            opponentNpcId: 'npc_dragon',
            requiredItems: ['item_sword_ghost'],
          }),
        ],
        npcs: [npc('npc_dragon')],
        locations: [loc('loc_start', { npcIds: ['npc_dragon'] })],
      }),
    );
    expect(result.deadlocks).toContainEqual({
      kind: 'combat-required-item-not-prefindable',
      beatId: 2,
      itemId: 'item_sword_ghost',
    });
  });

  // ----- Item-location reference sanity -------------------------------------

  it('flags an item referencing a non-existent location', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [beat(1, { type: 'HOOK' }), beat(2, { type: 'RESOLUTION' })],
        items: [
          item('item_x', {
            requiredForBeat: 2,
            initialLocation: 'loc_ghost',
          }),
        ],
      }),
    );
    expect(result.deadlocks).toContainEqual({
      kind: 'invalid-item-location',
      itemId: 'item_x',
      ref: 'loc_ghost',
    });
  });

  it('flags an item referencing an NPC that is not placed anywhere', () => {
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('npc_floating')],
        items: [
          item('item_x', {
            requiredForBeat: 2,
            initialLocation: 'npc:npc_floating',
          }),
        ],
      }),
    );
    // Both orphan-npc AND invalid-item-location should fire
    expect(result.deadlocks.some((d) => d.kind === 'orphan-npc')).toBe(true);
    expect(result.deadlocks).toContainEqual({
      kind: 'invalid-item-location',
      itemId: 'item_x',
      ref: 'npc:npc_floating',
    });
  });

  // ----- Optional/reward items are NOT enforced -----------------------------

  it('ignores optional and reward items for solvability', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [beat(1, { type: 'HOOK' }), beat(2, { type: 'RESOLUTION' })],
        locations: [
          loc('loc_start', { connectionIds: ['loc_gated'] }),
          loc('loc_gated', { requiredBeatId: 2 }),
        ],
        items: [
          item('item_optional', {
            purpose: 'optional',
            requiredForBeat: 2, // would be a soft-lock if critical, but isn't
            initialLocation: 'loc_gated',
          }),
          item('item_trophy', {
            purpose: 'reward',
            requiredForBeat: undefined,
            initialLocation: 'loc_gated',
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  // ----- Rule 6b: item / NPC name collision ---------------------------------
  // The talking-object regression: section-context-extract classified
  // a sentient entity ("Der Pfeifer" — a talking kettle mentor) as a passive
  // item, build-actions then materialized BOTH an NPC `pfeifer` and a
  // critical item `item_kessel_pfeifer` with the same display name. The
  // player can't tell them apart and the engine misroutes clicks.

  it('flags an item whose display name matches an NPC display name', () => {
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('pfeifer', { name: { de: 'Der Pfeifer', en: 'The Whistler' } })],
        locations: [loc('loc_start', { npcIds: ['pfeifer'] })],
        items: [
          item('item_kessel_pfeifer', {
            name: { de: 'Der Pfeifer', en: 'The Whistler' },
            purpose: 'optional',
            requiredForBeat: undefined,
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks).toContainEqual({
      kind: 'item-npc-name-collision',
      itemId: 'item_kessel_pfeifer',
      npcId: 'pfeifer',
      collidingName: 'Der Pfeifer',
    });
  });

  it('detects collisions even when the item adds a parenthetical hint', () => {
    // Recorded variant: LLM names the item "Der Pfeifer (Wasserkessel)" — same
    // identity, parenthetical category hint. Must still collide.
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('pfeifer', { name: { de: 'Der Pfeifer', en: 'The Whistler' } })],
        locations: [loc('loc_start', { npcIds: ['pfeifer'] })],
        items: [
          item('item_kessel_pfeifer', {
            name: { de: 'Der Pfeifer (Wasserkessel)', en: 'The Whistler (Kettle)' },
            purpose: 'optional',
            requiredForBeat: undefined,
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks.some((d) => d.kind === 'item-npc-name-collision')).toBe(true);
  });

  it('detects case-insensitive collisions', () => {
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('pfeifer', { name: { de: 'DER PFEIFER', en: 'THE WHISTLER' } })],
        locations: [loc('loc_start', { npcIds: ['pfeifer'] })],
        items: [
          item('item_kessel_pfeifer', {
            name: { de: 'der pfeifer', en: 'the whistler' },
            purpose: 'optional',
            requiredForBeat: undefined,
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks.some((d) => d.kind === 'item-npc-name-collision')).toBe(true);
  });

  it('does not flag items with unique names', () => {
    const result = validateSkeleton(
      skeleton({
        npcs: [npc('pfeifer', { name: { de: 'Der Pfeifer', en: 'The Whistler' } })],
        locations: [loc('loc_start', { npcIds: ['pfeifer'] })],
        items: [
          item('item_teesieb', {
            name: { de: 'Ein Teesieb', en: 'A tea strainer' },
            purpose: 'optional',
            requiredForBeat: undefined,
          }),
        ],
      }),
    );
    expect(result.deadlocks.filter((d) => d.kind === 'item-npc-name-collision')).toEqual([]);
  });

  it('routes item-npc-name-collision retries to the items phase', () => {
    const d: SkeletonDeadlock = {
      kind: 'item-npc-name-collision',
      itemId: 'item_kessel_pfeifer',
      npcId: 'pfeifer',
      collidingName: 'Der Pfeifer',
    };
    expect(phaseForDeadlock(d)).toBe('items');
    expect(deepestPhaseToRetry([d])).toBe('items');
  });
});

// ============================================================================
// trigger-unreachable — completion-predicate solvability
// ============================================================================

describe('validateSkeleton — trigger-unreachable', () => {
  it('flags has-item with unknown itemId', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_ghost'] } }),
          beat(2, { type: 'RESOLUTION' }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    const d = result.deadlocks.find((x) => x.kind === 'trigger-unreachable');
    expect(d).toBeTruthy();
    if (d && d.kind === 'trigger-unreachable') {
      expect(d.beatId).toBe(1);
      expect(d.rootPhase).toBe('interactables');
      expect(d.reason).toContain('item_ghost');
    }
  });

  it('flags has-knowledge with factId no interactable emits', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK', completion: { kind: 'has-knowledge', factIds: ['fact_unknown'] } }),
          beat(2, { type: 'RESOLUTION' }),
        ],
      }),
    );
    const d = result.deadlocks.find((x) => x.kind === 'trigger-unreachable');
    expect(d).toBeTruthy();
    if (d && d.kind === 'trigger-unreachable') {
      expect(d.rootPhase).toBe('interactables');
    }
  });

  it('accepts has-knowledge when an Interactable in a reachable location emits the fact', () => {
    // Type 'RESOLUTION' rather than 'DISCOVERY' so the new beat-too-shallow
    // rule doesn't fire (this test is about trigger-reachability, not depth).
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'RESOLUTION',
            completion: { kind: 'has-knowledge', factIds: ['fact_wahrheit'] },
          }),
        ],
        locations: [
          loc('loc_start', {
            connectionIds: [],
            interactables: [
              {
                id: 'ix_spiegel',
                name: { de: 'Spiegel', en: 'Mirror' },
                look: { llmFallback: true as const },
                useCombinations: {
                  item_irgendwas: {
                    events: [
                      { type: 'knowledgeGained', factId: 'fact_wahrheit', summary: { de: '', en: '' } },
                    ],
                  },
                },
                tier: 'chain',
                defaultGateMessage: { de: '.', en: '.' },
              },
            ],
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  it('accepts npc-status trigger when the NPC initialStatus already matches', () => {
    // Regression for the 2026-05-13 live-LLM SELF-CAPABLE failure:
    // hook ships hund_schorsch.initialStatus='friendly', a later beat
    // requires npc-status hund_schorsch=friendly. Validator should treat
    // the trigger as trivially true (the player meets it from turn 0).
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'RESOLUTION',
            completion: {
              kind: 'npc-status',
              npcId: 'npc_dog',
              status: 'friendly',
            },
          }),
        ],
        npcs: [npc('npc_dog', { initialStatus: 'friendly' })],
        locations: [loc('loc_start', { npcIds: ['npc_dog'] })],
      }),
    );
    expect(result.solvable).toBe(true);
    expect(
      result.deadlocks.find((d) => d.kind === 'trigger-unreachable'),
    ).toBeFalsy();
  });

  it('flags npc-status trigger when initialStatus differs and no action sets it', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'RESOLUTION',
            completion: {
              kind: 'npc-status',
              npcId: 'npc_dog',
              status: 'friendly',
            },
          }),
        ],
        npcs: [npc('npc_dog', { initialStatus: 'hostile' })],
        locations: [loc('loc_start', { npcIds: ['npc_dog'] })],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(
      result.deadlocks.some((d) => d.kind === 'trigger-unreachable'),
    ).toBe(true);
  });

  it('flags combat-won when no COMBAT beat references this opponent', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'CLIMAX',
            completion: { kind: 'combat-won', opponentNpcId: 'npc_phantom' },
          }),
        ],
      }),
    );
    const d = result.deadlocks.find((x) => x.kind === 'trigger-unreachable');
    expect(d).toBeTruthy();
    if (d && d.kind === 'trigger-unreachable') {
      expect(d.rootPhase).toBe('beats');
    }
  });

  it('flags any-of with all sub-triggers unreachable', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'OBSTACLE',
            completion: {
              kind: 'any-of',
              triggers: [
                { kind: 'has-item', itemIds: ['ghost_a'] },
                { kind: 'has-knowledge', factIds: ['ghost_fact'] },
              ],
            },
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks.some((d) => d.kind === 'trigger-unreachable')).toBe(true);
  });

  it('accepts any-of when at least one sub-trigger is reachable', () => {
    // Beat-type 'RESOLUTION' avoids the beat-too-shallow rule (any-of takes
    // min depth across branches; the visited-location branch is depth 1
    // which would fail the depth check on a mid-beat). The test's intent
    // is purely about reachability propagation through any-of.
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'RESOLUTION',
            completion: {
              kind: 'any-of',
              triggers: [
                { kind: 'has-item', itemIds: ['ghost_a'] }, // unreachable
                { kind: 'visited-location', locationIds: ['loc_start'] }, // reachable
              ],
            },
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  it('phaseForDeadlock returns the rootPhase carried by trigger-unreachable', () => {
    const result = validateSkeleton(
      skeleton({
        beats: [
          beat(1, { type: 'HOOK' }),
          beat(2, {
            type: 'CLIMAX',
            completion: { kind: 'combat-won', opponentNpcId: 'npc_phantom' },
          }),
        ],
      }),
    );
    const d = result.deadlocks.find((x) => x.kind === 'trigger-unreachable');
    expect(d).toBeTruthy();
    if (d) expect(phaseForDeadlock(d)).toBe('beats');
  });
});

// ============================================================================
// reachableLocations — direct tests
// ============================================================================

describe('reachableLocations', () => {
  it('returns empty when start location is itself gated above current beat', () => {
    const s = skeleton({
      locations: [loc('loc_start', { requiredBeatId: 3 })],
    });
    expect(reachableLocations(s, 1).size).toBe(0);
  });

  it('respects beat-gating mid-traversal', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_mid'] }),
        loc('loc_mid', { connectionIds: ['loc_end'], requiredBeatId: 3 }),
        loc('loc_end'),
      ],
    });
    const at1 = reachableLocations(s, 1);
    expect(at1.has('loc_start')).toBe(true);
    expect(at1.has('loc_mid')).toBe(false); // gated
    expect(at1.has('loc_end')).toBe(false); // unreachable through gated middle

    const at3 = reachableLocations(s, 3);
    expect(at3.has('loc_mid')).toBe(true);
    expect(at3.has('loc_end')).toBe(true);
  });
});

// ============================================================================
// computeDifficulty — heuristic monotonicity
// ============================================================================

// ============================================================================
// phaseForDeadlock + deepestPhaseToRetry — pipeline retry steering
// ============================================================================

describe('phaseForDeadlock', () => {
  const cases: Array<[SkeletonDeadlock, 'beats' | 'cast' | 'map' | 'items' | 'interactables' | 'dares' | 'self']> = [
    [{ kind: 'combat-opponent-missing', beatId: 3, opponentNpcId: 'x' }, 'beats'],
    // Combat-opponent-unreachable is a MAP-phase bug: the opponent NPC's
    // location-gate is owned by the build-map pass. Re-rolling from 'map'
    // gives the LLM a chance to either move the NPC to an earlier location
    // or drop the gate.
    [
      {
        kind: 'combat-opponent-unreachable',
        beatId: 4,
        opponentNpcId: 'npc_dragon',
        opponentLocation: 'loc_lair',
        locationGate: 5,
      },
      'map',
    ],
    [{ kind: 'orphan-npc', npcId: 'npc_x' }, 'map'],
    [{ kind: 'unreachable-location', locationId: 'loc_x' }, 'map'],
    [
      { kind: 'item-in-gated-location', itemId: 'i', itemBeat: 2, locationId: 'l', locationGate: 2 },
      'items',
    ],
    [{ kind: 'item-not-reachable-before-beat', itemId: 'i', beatId: 2, placedAt: 'l' }, 'items'],
    [{ kind: 'start-item-misplaced', itemId: 'i', placedAt: 'l' }, 'items'],
    [{ kind: 'combat-required-item-not-prefindable', beatId: 2, itemId: 'i' }, 'items'],
    [{ kind: 'invalid-item-location', itemId: 'i', ref: 'x' }, 'items'],
    // 2026-05-17 split: flavor-interactable-has-actions re-routes to 'dares'
    // because Pass A no longer emits dares — only Pass B can target a flavor.
    [{ kind: 'flavor-interactable-has-actions', interactableId: 'ix' }, 'dares'],
    [{ kind: 'easter-egg-interactable-without-action', interactableId: 'ix' }, 'interactables'],
    [{ kind: 'too-few-chain-hotspots', have: 0, need: 5 }, 'interactables'],
    [{ kind: 'too-few-use-combos', have: 0, need: 3 }, 'interactables'],
  ];

  for (const [deadlock, expected] of cases) {
    it(`classifies ${deadlock.kind} as ${expected}-phase`, () => {
      expect(phaseForDeadlock(deadlock)).toBe(expected);
    });
  }
});

describe('deepestPhaseToRetry', () => {
  it('returns "self" for an empty list (fallback to shallowest phase)', () => {
    expect(deepestPhaseToRetry([])).toBe('self');
  });

  it('returns "items" when all deadlocks are items-phase', () => {
    expect(
      deepestPhaseToRetry([
        { kind: 'start-item-misplaced', itemId: 'i', placedAt: 'l' },
        { kind: 'item-not-reachable-before-beat', itemId: 'i2', beatId: 3, placedAt: 'l2' },
      ]),
    ).toBe('items');
  });

  it('returns "interactables" when interactables + dares deadlocks both fire (interactables wins, deeper phase)', () => {
    // 2026-05-17 split: flavor-interactable-has-actions routes to 'dares'
    // (Pass B-only fix), too-few-chain-hotspots stays at 'interactables'.
    // When both fire, interactables is the deeper phase (ordering:
    // beats > cast > map > items > interactables > dares > self).
    expect(
      deepestPhaseToRetry([
        { kind: 'flavor-interactable-has-actions', interactableId: 'ix1' },
        { kind: 'too-few-chain-hotspots', have: 0, need: 5 },
      ]),
    ).toBe('interactables');
  });

  it('returns "dares" when only dares-phase deadlocks are present', () => {
    expect(
      deepestPhaseToRetry([
        { kind: 'flavor-interactable-has-actions', interactableId: 'ix1' },
      ]),
    ).toBe('dares');
  });

  it('returns "items" when an items-phase deadlock overrides interactables-phase ones', () => {
    expect(
      deepestPhaseToRetry([
        { kind: 'too-few-chain-hotspots', have: 0, need: 5 },
        { kind: 'item-not-reachable-before-beat', itemId: 'i', beatId: 2, placedAt: 'l' },
      ]),
    ).toBe('items');
  });

  it('returns "map" when there is a map-phase deadlock', () => {
    expect(
      deepestPhaseToRetry([
        { kind: 'start-item-misplaced', itemId: 'i', placedAt: 'l' },
        { kind: 'orphan-npc', npcId: 'npc_x' },
      ]),
    ).toBe('map');
  });

  it('returns "beats" when there is a beats-phase deadlock (overrides map + items + interactables)', () => {
    expect(
      deepestPhaseToRetry([
        { kind: 'start-item-misplaced', itemId: 'i', placedAt: 'l' },
        { kind: 'orphan-npc', npcId: 'npc_x' },
        { kind: 'combat-opponent-missing', beatId: 3, opponentNpcId: 'x' },
      ]),
    ).toBe('beats');
  });
});

// ============================================================================
// Sizing-driven floors — beat-too-shallow + minLocations/Hotspots/UseCombos
// ============================================================================

describe('sizing floors', () => {
  const targets: BuildTargets = {
    actionBudget: 60,
    beatCount: 5,
    minLocations: 5,
    minChainHotspots: 4,
    minUseCombos: 3,
    actionsPerBeat: 12,
  };

  // ----- beat-too-shallow ---------------------------------------------------

  it('flags a 1-item OBSTACLE-beat (has-item with single id)', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'OBSTACLE',
          completion: { kind: 'has-item', itemIds: ['item_a'] },
        }),
        beat(3, { type: 'RESOLUTION' }),
      ],
    });
    const r = validateSkeleton(s, LAX_TARGETS);
    expect(r.deadlocks).toContainEqual({ kind: 'beat-too-shallow', beatId: 2, depth: 1 });
  });

  it('accepts an OBSTACLE-beat with all-of of 2 sub-triggers', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'OBSTACLE',
          completion: {
            kind: 'all-of',
            triggers: [
              { kind: 'has-item', itemIds: ['item_a'] },
              { kind: 'has-knowledge', factIds: ['fact_x'] },
            ],
          },
        }),
        beat(3, { type: 'RESOLUTION' }),
      ],
    });
    const r = validateSkeleton(s, LAX_TARGETS);
    expect(r.deadlocks.filter((d) => d.kind === 'beat-too-shallow')).toEqual([]);
  });

  it('accepts a DISCOVERY-beat with has-knowledge of 2 factIds', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'DISCOVERY',
          completion: { kind: 'has-knowledge', factIds: ['a', 'b'] },
        }),
        beat(3, { type: 'RESOLUTION' }),
      ],
    });
    const r = validateSkeleton(s, LAX_TARGETS);
    expect(r.deadlocks.filter((d) => d.kind === 'beat-too-shallow')).toEqual([]);
  });

  it('flags an any-of OBSTACLE where one branch is depth-1 (min over branches)', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'OBSTACLE',
          completion: {
            kind: 'any-of',
            triggers: [
              { kind: 'has-item', itemIds: ['a', 'b'] }, // depth 2
              { kind: 'has-knowledge', factIds: ['x'] }, // depth 1 — cheap path
            ],
          },
        }),
        beat(3, { type: 'RESOLUTION' }),
      ],
    });
    const r = validateSkeleton(s, LAX_TARGETS);
    expect(r.deadlocks).toContainEqual({ kind: 'beat-too-shallow', beatId: 2, depth: 1 });
  });

  it('exempts HOOK + RESOLUTION + COMBAT from the depth check', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'visited-location', locationIds: ['loc_start'] } }),
        combat(2, {
          opponentNpcId: 'npc_villain',
          completion: { kind: 'combat-won', opponentNpcId: 'npc_villain' },
        }),
        beat(3, { type: 'RESOLUTION', completion: { kind: 'has-knowledge', factIds: ['done'] } }),
      ],
      npcs: [npc('npc_villain')],
      locations: [loc('loc_start', { npcIds: ['npc_villain'] })],
    });
    const r = validateSkeleton(s, LAX_TARGETS);
    expect(r.deadlocks.filter((d) => d.kind === 'beat-too-shallow')).toEqual([]);
  });

  it('phaseForDeadlock routes beat-too-shallow back to beats', () => {
    expect(phaseForDeadlock({ kind: 'beat-too-shallow', beatId: 2, depth: 1 })).toBe('beats');
  });

  // ----- target floors ------------------------------------------------------
  //
  // The validator applies a 10% buffer to all target floors (see comment in
  // skeletonValidator.ts § 9): a prompt target of N produces an effective
  // reject threshold of `Math.floor(N * 0.9)`. So with targets.minLocations=5
  // the validator only rejects at <4, with minChainHotspots=4 only at <3,
  // with minUseCombos=3 only at <2.

  it('flags too few locations against the buffered target floor', () => {
    const r = validateSkeleton(skeleton(), targets);
    // target=5 → effective=4 (floor(5*0.9))
    expect(r.deadlocks).toContainEqual({ kind: 'too-few-locations', have: 1, need: 4 });
  });

  it('flags too few chain hotspots against the buffered floor', () => {
    // Build a 5-location skeleton with only 2 chain-tier interactables.
    const locations = ['loc_start', 'loc_a', 'loc_b', 'loc_c', 'loc_d'].map((id, idx) =>
      loc(id, {
        connectionIds: idx === 0 ? ['loc_a'] : idx === 1 ? ['loc_b'] : idx === 2 ? ['loc_c'] : idx === 3 ? ['loc_d'] : [],
        interactables: idx < 2
          ? [
              {
                id: `ix_${id}`,
                name: { de: 'x', en: 'x' },
                look: { text: { de: '.', en: '.' } },
                tier: 'chain',
                defaultGateMessage: { de: '.', en: '.' },
                useCombinations: { item_x: { events: [] } },
              },
            ]
          : [],
      }),
    );
    const r = validateSkeleton(skeleton({ locations }), targets);
    // target=4 → effective=3 (floor(4*0.9))
    expect(r.deadlocks).toContainEqual({ kind: 'too-few-chain-hotspots', have: 2, need: 3 });
  });

  it('accepts a 10% drift on chain hotspots (regression: 17 vs target 18 should NOT fail)', () => {
    // Reproduces the 2026-05-16 pipeline failure where the LLM produced 17
    // chain hotspots against a target floor of 18 — 5.5% drift, should pass.
    const driftTargets: BuildTargets = {
      ...targets,
      minChainHotspots: 18,
    };
    // Build a skeleton with exactly 17 chain hotspots (within buffer).
    const locations = ['loc_start', 'loc_a', 'loc_b', 'loc_c', 'loc_d'].map((id, idx) =>
      loc(id, {
        connectionIds: idx === 0 ? ['loc_a'] : idx === 1 ? ['loc_b'] : idx === 2 ? ['loc_c'] : idx === 3 ? ['loc_d'] : [],
        interactables: Array.from({ length: idx === 0 ? 5 : 3 }, (_, i) => ({
          id: `ix_${id}_${i}`,
          name: { de: 'x', en: 'x' },
          look: { text: { de: '.', en: '.' } },
          tier: 'chain' as const,
          defaultGateMessage: { de: '.', en: '.' },
          useCombinations: { item_x: { events: [] } },
        })),
      }),
    );
    // 5 + 3 + 3 + 3 + 3 = 17 chain hotspots, target=18, effective=floor(18*0.9)=16, 17 ≥ 16 ✓
    const r = validateSkeleton(skeleton({ locations }), driftTargets);
    expect(r.deadlocks.filter((d) => d.kind === 'too-few-chain-hotspots')).toEqual([]);
  });

  it('flags too few use-combos adventure-wide', () => {
    // 5 locations, 5 chain hotspots, but only 1 useCombinations entry total.
    const locations = ['loc_start', 'loc_a', 'loc_b', 'loc_c', 'loc_d'].map((id, idx) =>
      loc(id, {
        connectionIds: idx === 0 ? ['loc_a'] : idx === 1 ? ['loc_b'] : idx === 2 ? ['loc_c'] : idx === 3 ? ['loc_d'] : [],
        interactables: [
          {
            id: `ix_${id}`,
            name: { de: 'x', en: 'x' },
            look: { text: { de: '.', en: '.' } },
            tier: 'chain',
            defaultGateMessage: { de: '.', en: '.' },
            // Only loc_start carries a useCombination; others get a dare so
            // they still count as chain-tier without breaking the F.3 rule.
            ...(idx === 0
              ? { useCombinations: { item_x: { events: [] } } }
              : {
                  dare: {
                    kind: 'dice' as const,
                    difficulty: 'easy' as const,
                    onSuccess: { events: [] },
                    onPartial: { events: [] },
                    onFail: { events: [] },
                    recoveryOnFail: { activatesInteractableIds: [] },
                  },
                }),
          },
        ],
      }),
    );
    const r = validateSkeleton(skeleton({ locations }), targets);
    // target=3 → effective=2 (floor(3*0.9))
    expect(r.deadlocks).toContainEqual({ kind: 'too-few-use-combos', have: 1, need: 2 });
  });

  it('counts useCombinations from playerSelf towards the floor', () => {
    const locations = ['loc_start', 'loc_a', 'loc_b', 'loc_c', 'loc_d'].map((id, idx) =>
      loc(id, {
        connectionIds: idx === 0 ? ['loc_a'] : idx === 1 ? ['loc_b'] : idx === 2 ? ['loc_c'] : idx === 3 ? ['loc_d'] : [],
        interactables: [
          {
            id: `ix_${id}`,
            name: { de: 'x', en: 'x' },
            look: { text: { de: '.', en: '.' } },
            tier: 'chain',
            defaultGateMessage: { de: '.', en: '.' },
            useCombinations: { item_x: { events: [] } },
          },
        ],
      }),
    );
    // 5 ix-useCombos + 0 self → 5 ≥ minUseCombos=3 → no deadlock
    // Now make ix only carry dare (zero combos), playerSelf provides all.
    const locsDareOnly = locations.map((l) => ({
      ...l,
      interactables: l.interactables.map((ix) => ({
        id: ix.id,
        name: ix.name,
        look: ix.look,
        tier: ix.tier,
        defaultGateMessage: ix.defaultGateMessage,
        dare: {
          kind: 'dice' as const,
          difficulty: 'easy' as const,
          onSuccess: { events: [] },
          onPartial: { events: [] },
          onFail: { events: [] },
          recoveryOnFail: { activatesInteractableIds: [] },
        },
      })),
    }));
    const s = skeleton({
      locations: locsDareOnly,
      playerSelf: {
        name: { de: '', en: '' },
        look: { text: { de: '', en: '' } },
        useCombinations: {
          item_a: { events: [] },
          item_b: { events: [] },
          item_c: { events: [] },
        },
      },
    });
    const r = validateSkeleton(s, targets);
    expect(r.deadlocks.filter((d) => d.kind === 'too-few-use-combos')).toEqual([]);
  });
});

// ============================================================================
// Phase F.3 — purpose-tier shape constraints
// ============================================================================

describe('validateSkeleton — F.3 purpose constraints', () => {
  it('flags a flavor-interactable that carries useCombinations', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', {
            interactables: [
              {
                id: 'ix_wind',
                name: { de: 'Wind', en: 'Wind' },
                look: { text: { de: '...', en: '...' } },
                tier: 'flavor',
                defaultGateMessage: { de: '.', en: '.' },
                useCombinations: {
                  item_x: { events: [] },
                },
              },
            ],
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks).toContainEqual({
      kind: 'flavor-interactable-has-actions',
      interactableId: 'ix_wind',
    });
  });

  it('flags a flavor-interactable that carries a dare', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', {
            interactables: [
              {
                id: 'ix_painting',
                name: { de: 'Gemälde', en: 'Painting' },
                look: { text: { de: '...', en: '...' } },
                tier: 'flavor',
                defaultGateMessage: { de: '.', en: '.' },
                dare: {
                  kind: 'dice',
                  difficulty: 'easy',
                  onSuccess: { events: [] },
                  onPartial: { events: [] },
                  onFail: { events: [] },
                  recoveryOnFail: { activatesInteractableIds: [] },
                },
              },
            ],
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks).toContainEqual({
      kind: 'flavor-interactable-has-actions',
      interactableId: 'ix_painting',
    });
  });

  it('flags an easter-egg-interactable with neither useCombinations nor dare', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', {
            interactables: [
              {
                id: 'ix_pebble',
                name: { de: 'Kiesel', en: 'Pebble' },
                look: { text: { de: '...', en: '...' } },
                tier: 'easter-egg',
                defaultGateMessage: { de: '.', en: '.' },
              },
            ],
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(false);
    expect(result.deadlocks).toContainEqual({
      kind: 'easter-egg-interactable-without-action',
      interactableId: 'ix_pebble',
    });
  });

  it('accepts a flavor-interactable with only LOOK', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', {
            interactables: [
              {
                id: 'ix_wind',
                name: { de: 'Wind', en: 'Wind' },
                look: { text: { de: 'Der Wind weht.', en: 'The wind blows.' } },
                tier: 'flavor',
                defaultGateMessage: { de: '...', en: '...' },
              },
            ],
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });

  it('accepts an easter-egg-interactable with useCombinations', () => {
    const result = validateSkeleton(
      skeleton({
        locations: [
          loc('loc_start', {
            interactables: [
              {
                id: 'ix_chest',
                name: { de: 'Truhe', en: 'Chest' },
                look: { text: { de: '...', en: '...' } },
                tier: 'easter-egg',
                defaultGateMessage: { de: '.', en: '.' },
                useCombinations: {
                  item_x: { events: [] },
                },
              },
            ],
          }),
        ],
      }),
    );
    expect(result.solvable).toBe(true);
  });
});
