/**
 * buildActionsHelpers — deterministic between-LLM-pass fixes.
 *
 * Covers the 8 exported helpers used by the items/interactables/self
 * pipeline phases. Builders below are minimal shapes — each test only
 * sets the fields the helper actually inspects.
 */
import { describe, it, expect } from 'vitest';
import {
  collectNpcStatusRefs,
  collectHasItemRefs,
  reconcileItemLocations,
  enforcePickupableForRequiredItems,
  dropItemsWithNpcNameCollision,
  sanitizeMalformedInteractables,
  sanitizeMalformedBeats,
  dropInteractablesReferencingUnknownItems,
  dropSelfUseCombosWithUnknownKeys,
  reconcileMapNpcPlacements,
} from '@/lib/services/adventure/buildActionsHelpers';
import type {
  BuildBeatsOutput,
  BuildCastOutput,
  BuildMapOutput,
  BuildItemsOutput,
  BuildInteractablesOutput,
  BuildSelfOutput,
  BuildWorldOutput,
} from '@/lib/api/schemas/adventure.schemas';

type Item = BuildItemsOutput['items'][number];
type Interactable = BuildInteractablesOutput['interactables'][number];
type PlayerSelf = BuildSelfOutput['playerSelf'];
type Beat = BuildBeatsOutput['beats'][number];
type Location = BuildWorldOutput['locations'][number];
type Npc = BuildWorldOutput['npcs'][number];

// ============================================================================
// Builders
// ============================================================================

// Builders use explicit `field: undefined` for Zod's optional()-after-transform
// fields so the structural typecheck doesn't drift. Spread of Partial<T>
// overrides any field after.

const item = (id: string, overrides: Partial<Item> = {}): Item => ({
  id,
  name: { de: id, en: id },
  description: { de: '...', en: '...' },
  purpose: 'critical',
  requiredForBeat: undefined,
  pickupable: true,
  initialLocation: 'loc_start',
  ...overrides,
});

const loc = (id: string, overrides: Partial<Location> = {}): Location => ({
  id,
  name: { de: id, en: id },
  description: { de: '...', en: '...' },
  npcIds: [],
  connectionIds: [],
  interactableIds: [],
  biome: 'plains',
  requiredBeatId: undefined,
  ...overrides,
});

const npc = (id: string, name: string, overrides: Partial<Npc> = {}): Npc => ({
  id,
  name: { de: name, en: name },
  role: { de: 'Helfer', en: 'helper' },
  dialogueHints: { de: '...', en: '...' },
  initialStatus: 'neutral',
  bookEntityId: undefined,
  ...overrides,
});

const beat = (id: number, overrides: Partial<Beat> = {}): Beat => ({
  id,
  type: 'OBSTACLE',
  title: { de: `B${id}`, en: `B${id}` },
  summary: { de: '...', en: '...' },
  completionCriteria: 'done',
  completion: { kind: 'all-of', triggers: [] },
  requiredItems: undefined,
  requiredKnowledge: undefined,
  gateMessage: undefined,
  startLocationId: undefined,
  ...overrides,
} as Beat);

// 2026-05-17 split: Pass-A Interactable has no `dare` field. Tests for the
// post-merge skeleton shape should use `MergedInteractable` (= Interactable
// & { dare? }) — but the dare field can be added inline via overrides cast
// when needed (e.g. for tier-downgrade tests on merged interactables).
const interactable = (id: string, overrides: Partial<Interactable> = {}): Interactable => ({
  id,
  name: { de: id, en: id },
  look: { text: { de: '...', en: '...' } },
  locationId: 'loc_start',
  tier: 'chain',
  defaultGateMessage: { de: '...', en: '...' },
  useCombinations: undefined,
  removeAfterUse: undefined,
  gateOverrides: undefined,
  ...overrides,
});

const playerSelf = (overrides: Partial<PlayerSelf> = {}): PlayerSelf => ({
  name: { de: 'Held', en: 'Hero' },
  bookEntityId: undefined,
  archetype: undefined,
  look: { text: { de: '...', en: '...' } },
  useCombinations: undefined,
  dares: undefined,
  talkSeeds: undefined,
  ...overrides,
});

// ============================================================================
// collectNpcStatusRefs
// ============================================================================

describe('collectNpcStatusRefs', () => {
  it('returns empty on non-object input', () => {
    expect(collectNpcStatusRefs(null)).toEqual([]);
    expect(collectNpcStatusRefs(undefined)).toEqual([]);
    expect(collectNpcStatusRefs('foo')).toEqual([]);
  });

  it('extracts a direct npc-status trigger', () => {
    const t = { kind: 'npc-status', npcId: 'npc_a', status: 'friendly' };
    expect(collectNpcStatusRefs(t)).toEqual([{ npcId: 'npc_a', status: 'friendly' }]);
  });

  it('walks all-of and any-of recursively', () => {
    const t = {
      kind: 'all-of',
      triggers: [
        { kind: 'npc-status', npcId: 'a', status: 'friendly' },
        {
          kind: 'any-of',
          triggers: [
            { kind: 'npc-status', npcId: 'b', status: 'hostile' },
            { kind: 'has-item', itemIds: ['x'] },
          ],
        },
      ],
    };
    expect(collectNpcStatusRefs(t)).toEqual([
      { npcId: 'a', status: 'friendly' },
      { npcId: 'b', status: 'hostile' },
    ]);
  });

  it('ignores npc-status nodes with missing npcId/status', () => {
    const t = { kind: 'npc-status', npcId: 'a' };
    expect(collectNpcStatusRefs(t)).toEqual([]);
  });
});

// ============================================================================
// collectHasItemRefs
// ============================================================================

describe('collectHasItemRefs', () => {
  it('returns empty on non-object input', () => {
    expect(collectHasItemRefs(null)).toEqual([]);
  });

  it('extracts itemIds from a direct has-item trigger', () => {
    const t = { kind: 'has-item', itemIds: ['a', 'b'] };
    expect(collectHasItemRefs(t)).toEqual(['a', 'b']);
  });

  it('walks all-of/any-of and accumulates ids', () => {
    const t = {
      kind: 'any-of',
      triggers: [
        { kind: 'has-item', itemIds: ['x'] },
        { kind: 'all-of', triggers: [{ kind: 'has-item', itemIds: ['y', 'z'] }] },
      ],
    };
    expect(collectHasItemRefs(t)).toEqual(['x', 'y', 'z']);
  });

  it('skips non-string itemId entries', () => {
    const t = { kind: 'has-item', itemIds: ['a', 42, null, 'b'] };
    expect(collectHasItemRefs(t)).toEqual(['a', 'b']);
  });
});

// ============================================================================
// reconcileItemLocations
// ============================================================================

describe('reconcileItemLocations', () => {
  const locations: Location[] = [loc('loc_start'), loc('loc_forest')];
  const startId = 'loc_start';

  it('leaves valid initialLocation untouched', () => {
    const items = [item('a', { initialLocation: 'loc_forest' })];
    const result = reconcileItemLocations(items, locations, startId, new Map());
    expect(result.fixes).toEqual([]);
    expect(result.items[0].initialLocation).toBe('loc_forest');
  });

  it('reassigns unknown location to start', () => {
    const items = [item('a', { initialLocation: 'loc_void' })];
    const result = reconcileItemLocations(items, locations, startId, new Map());
    expect(result.fixes).toEqual([
      { kind: 'item-location-unknown-location', itemId: 'a', from: 'loc_void', to: 'loc_start' },
    ]);
    expect(result.items[0].initialLocation).toBe('loc_start');
  });

  it('leaves npc:<id> alone when NPC is placed', () => {
    const npcIndex = new Map([['npc_a', 'loc_forest']]);
    const items = [item('a', { initialLocation: 'npc:npc_a' })];
    const result = reconcileItemLocations(items, locations, startId, npcIndex);
    expect(result.fixes).toEqual([]);
    expect(result.items[0].initialLocation).toBe('npc:npc_a');
  });

  it('reassigns npc:<id> to start when NPC is unplaced', () => {
    const items = [item('a', { initialLocation: 'npc:phantom' })];
    const result = reconcileItemLocations(items, locations, startId, new Map());
    expect(result.fixes).toEqual([
      { kind: 'item-location-npc-unplaced', itemId: 'a', npcId: 'phantom', to: 'loc_start' },
    ]);
    expect(result.items[0].initialLocation).toBe('loc_start');
  });
});

// ============================================================================
// enforcePickupableForRequiredItems
// ============================================================================

describe('enforcePickupableForRequiredItems', () => {
  it('does not touch items that are already pickupable', () => {
    const beats = [beat(1, { requiredItems: ['key'] })];
    const items = [item('key', { pickupable: true })];
    const result = enforcePickupableForRequiredItems(items, beats);
    expect(result.fixes).toEqual([]);
    expect(result.items[0].pickupable).toBe(true);
  });

  it('forces pickupable on items referenced via beats[].requiredItems', () => {
    const beats = [beat(1, { requiredItems: ['key'] })];
    const items = [item('key', { pickupable: false })];
    const result = enforcePickupableForRequiredItems(items, beats);
    expect(result.fixes).toEqual([{ kind: 'pickupable-enforced', itemId: 'key', was: false }]);
    expect(result.items[0].pickupable).toBe(true);
  });

  it('also forces pickupable for items in completion.has-item triggers', () => {
    const beats = [
      beat(1, { completion: { kind: 'has-item', itemIds: ['ranke'] } } as Partial<Beat>),
    ];
    const items = [item('ranke', { pickupable: false })];
    const result = enforcePickupableForRequiredItems(items, beats);
    expect(result.items[0].pickupable).toBe(true);
    expect(result.fixes).toHaveLength(1);
  });

  it('ignores items not referenced by any beat', () => {
    const beats = [beat(1, { requiredItems: ['key'] })];
    const items = [item('decor', { pickupable: false })];
    const result = enforcePickupableForRequiredItems(items, beats);
    expect(result.fixes).toEqual([]);
    expect(result.items[0].pickupable).toBe(false);
  });
});

// ============================================================================
// dropItemsWithNpcNameCollision
// ============================================================================

describe('dropItemsWithNpcNameCollision', () => {
  it('drops items whose name matches an NPC name (case-insensitive)', () => {
    const npcs = [npc('npc_schorsch', 'Schorsch')];
    const items = [item('item_schorsch', { name: { de: 'schorsch', en: 'Schorsch' } })];
    const result = dropItemsWithNpcNameCollision(items, npcs);
    expect(result.drops).toHaveLength(1);
    expect(result.drops[0].itemId).toBe('item_schorsch');
    expect(result.drops[0].npcId).toBe('npc_schorsch');
    expect(result.items).toHaveLength(0);
  });

  it('strips trailing parenthetical hints before matching', () => {
    const npcs = [npc('npc_pfeifer', 'Der Pfeifer')];
    const items = [
      item('item_pfe', { name: { de: 'Der Pfeifer (Wasserkessel)', en: 'The Whistler (Kettle)' } }),
    ];
    const result = dropItemsWithNpcNameCollision(items, npcs);
    expect(result.drops).toHaveLength(1);
    expect(result.items).toHaveLength(0);
  });

  it('keeps items whose names do not match any NPC', () => {
    const npcs = [npc('npc_a', 'Alice')];
    const items = [item('key', { name: { de: 'Schlüssel', en: 'Key' } })];
    const result = dropItemsWithNpcNameCollision(items, npcs);
    expect(result.drops).toEqual([]);
    expect(result.items).toHaveLength(1);
  });

  it('handles items with empty names safely', () => {
    const npcs = [npc('npc_a', 'Alice')];
    const items = [item('blank', { name: { de: '', en: '' } })];
    const result = dropItemsWithNpcNameCollision(items, npcs);
    expect(result.drops).toEqual([]);
    expect(result.items).toHaveLength(1);
  });
});

// ============================================================================
// sanitizeMalformedInteractables
// ============================================================================

describe('sanitizeMalformedInteractables', () => {
  it('returns 0 on non-object input', () => {
    expect(sanitizeMalformedInteractables(null)).toBe(0);
    expect(sanitizeMalformedInteractables(undefined)).toBe(0);
    expect(sanitizeMalformedInteractables('foo')).toBe(0);
  });

  it('returns 0 when interactables[] is missing or not an array', () => {
    expect(sanitizeMalformedInteractables({})).toBe(0);
    expect(sanitizeMalformedInteractables({ interactables: 'nope' })).toBe(0);
  });

  it('drops entries missing locationId', () => {
    const raw = {
      interactables: [
        { id: 'a', locationId: 'loc_1' },
        { id: 'b' },
        { id: 'c', locationId: 'loc_2' },
      ],
    };
    const dropped = sanitizeMalformedInteractables(raw);
    expect(dropped).toBe(1);
    expect(raw.interactables).toHaveLength(2);
    expect(raw.interactables.map((e) => (e as { id: string }).id)).toEqual(['a', 'c']);
  });

  it('drops entries missing id', () => {
    const raw = {
      interactables: [{ locationId: 'loc_1' }, { id: 'b', locationId: 'loc_2' }],
    };
    const dropped = sanitizeMalformedInteractables(raw);
    expect(dropped).toBe(1);
    expect(raw.interactables).toHaveLength(1);
  });

  it('drops non-object entries', () => {
    const raw = { interactables: [null, 'string', 42, { id: 'a', locationId: 'loc' }] };
    const dropped = sanitizeMalformedInteractables(raw);
    expect(dropped).toBe(3);
    expect(raw.interactables).toHaveLength(1);
  });

  it('mutates the input only when something was dropped', () => {
    const raw = { interactables: [{ id: 'a', locationId: 'loc_1' }] };
    const original = raw.interactables;
    const dropped = sanitizeMalformedInteractables(raw);
    expect(dropped).toBe(0);
    expect(raw.interactables).toBe(original);
  });
});

// ============================================================================
// sanitizeMalformedBeats — combatMinigame.difficulty injection
// ============================================================================

describe('sanitizeMalformedBeats', () => {
  it('returns 0 on non-object input', () => {
    expect(sanitizeMalformedBeats(null)).toBe(0);
    expect(sanitizeMalformedBeats(undefined)).toBe(0);
    expect(sanitizeMalformedBeats('foo')).toBe(0);
    expect(sanitizeMalformedBeats(42)).toBe(0);
  });

  it('returns 0 when beats[] is missing or not an array', () => {
    expect(sanitizeMalformedBeats({})).toBe(0);
    expect(sanitizeMalformedBeats({ beats: 'nope' })).toBe(0);
    expect(sanitizeMalformedBeats({ beats: null })).toBe(0);
  });

  it('injects beat.difficulty into combatMinigame when missing — the production-bug case', () => {
    const raw = {
      beats: [
        {
          id: 4,
          type: 'COMBAT',
          difficulty: 'medium',
          combatMinigame: { kind: 'simon-says' },
        },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(1);
    expect(raw.beats[0].combatMinigame).toEqual({
      kind: 'simon-says',
      difficulty: 'medium',
    });
  });

  it('falls back to "medium" when beat.difficulty is missing', () => {
    const raw = {
      beats: [
        { id: 4, type: 'COMBAT', combatMinigame: { kind: 'simon-says' } },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(1);
    expect((raw.beats[0].combatMinigame as unknown as { difficulty: string }).difficulty).toBe('medium');
  });

  it('falls back to "medium" when beat.difficulty is not a valid enum value', () => {
    const raw = {
      beats: [
        { id: 4, type: 'COMBAT', difficulty: 'extreme', combatMinigame: { kind: 'simon-says' } },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(1);
    expect((raw.beats[0].combatMinigame as unknown as { difficulty: string }).difficulty).toBe('medium');
  });

  it('leaves valid combatMinigame untouched (returns 0)', () => {
    const raw = {
      beats: [
        {
          id: 4,
          type: 'COMBAT',
          difficulty: 'hard',
          combatMinigame: { kind: 'simon-says', difficulty: 'hard' },
        },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(0);
    expect(raw.beats[0].combatMinigame).toEqual({ kind: 'simon-says', difficulty: 'hard' });
  });

  it('ignores non-COMBAT beats even if they have a stray combatMinigame field', () => {
    const raw = {
      beats: [
        { id: 1, type: 'HOOK', combatMinigame: { kind: 'simon-says' } },
        { id: 2, type: 'DISCOVERY', combatMinigame: { kind: 'simon-says' } },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(0);
  });

  it('no-ops when COMBAT beat has no combatMinigame at all (legacy W6 path)', () => {
    const raw = {
      beats: [{ id: 4, type: 'COMBAT', difficulty: 'medium' }],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(0);
  });

  it('skips combatMinigame that is null or non-object (defensive — Zod will reject later)', () => {
    const raw = {
      beats: [
        { id: 4, type: 'COMBAT', difficulty: 'medium', combatMinigame: null },
        { id: 5, type: 'COMBAT', difficulty: 'easy', combatMinigame: 'simon-says' },
        { id: 6, type: 'COMBAT', difficulty: 'hard', combatMinigame: [1, 2, 3] },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(0);
  });

  it('overwrites a non-string difficulty (e.g. number) — empirical drift mode', () => {
    const raw = {
      beats: [
        { id: 4, type: 'COMBAT', difficulty: 'hard', combatMinigame: { kind: 'simon-says', difficulty: 2 } },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(1);
    expect((raw.beats[0].combatMinigame as unknown as { difficulty: string }).difficulty).toBe('hard');
  });

  it('counts each malformed beat separately when multiple COMBAT beats drift', () => {
    const raw = {
      beats: [
        { id: 1, type: 'HOOK' },
        { id: 4, type: 'COMBAT', difficulty: 'medium', combatMinigame: { kind: 'simon-says' } },
        { id: 5, type: 'COMBAT', difficulty: 'easy', combatMinigame: { kind: 'pendulum-strike' } },
        { id: 6, type: 'RESOLUTION' },
      ],
    };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(2);
    expect((raw.beats[1].combatMinigame as unknown as { difficulty: string }).difficulty).toBe('medium');
    expect((raw.beats[2].combatMinigame as unknown as { difficulty: string }).difficulty).toBe('easy');
  });

  it('ignores non-object beat entries', () => {
    const raw = { beats: [null, 'string', 42] };
    const fixes = sanitizeMalformedBeats(raw);
    expect(fixes).toBe(0);
  });
});

// ============================================================================
// dropInteractablesReferencingUnknownItems
// ============================================================================

describe('dropInteractablesReferencingUnknownItems', () => {
  const items: Item[] = [item('item_key'), item('item_torch')];

  const outcome = (narr: string) => ({
    narration: { de: narr, en: narr },
    events: [],
  });

  it('passes through interactables without useCombinations', () => {
    const ix = [interactable('ix_a', { tier: 'flavor' })];
    const result = dropInteractablesReferencingUnknownItems(ix, items);
    expect(result.fixes).toEqual([]);
    expect(result.interactables).toEqual(ix);
  });

  it('drops useCombinations keys that reference unknown items', () => {
    const ix = [
      interactable('ix_a', {
        useCombinations: { item_key: outcome('open'), item_phantom: outcome('???') },
      }),
    ];
    const result = dropInteractablesReferencingUnknownItems(ix, items);
    expect(result.fixes).toEqual([
      { kind: 'interactable-key-dropped', interactableId: 'ix_a', removedKey: 'item_phantom' },
    ]);
    expect(Object.keys(result.interactables[0].useCombinations ?? {})).toEqual(['item_key']);
  });

  it('keeps knowledge:<factId> keys untouched', () => {
    const ix = [
      interactable('ix_a', {
        useCombinations: { 'knowledge:mut_fact': outcome('think') },
      }),
    ];
    const result = dropInteractablesReferencingUnknownItems(ix, items);
    expect(result.fixes).toEqual([]);
    expect(result.interactables[0].useCombinations).toEqual({
      'knowledge:mut_fact': outcome('think'),
    });
  });

  // 2026-05-17 split: tier-downgrade is no longer the responsibility of
  // dropInteractablesReferencingUnknownItems — it moved to
  // `downgradeChainHotspotsWithoutActions` which runs POST-merge in
  // assembleSkeleton. dropInteractablesReferencingUnknownItems now only
  // drops invalid useCombinations keys; tier stays chain.
  it('drops phantom item-keys but keeps tier=chain (downgrade moved post-merge)', () => {
    const ix = [
      interactable('ix_a', {
        tier: 'chain',
        useCombinations: { item_phantom: outcome('???') },
      }),
    ];
    const result = dropInteractablesReferencingUnknownItems(ix, items);
    expect(result.interactables[0].tier).toBe('chain');
    expect(result.fixes.some((f) => f.kind === 'interactable-tier-downgraded')).toBe(false);
    expect(result.fixes.some((f) => f.kind === 'interactable-key-dropped')).toBe(true);
  });
});

// ============================================================================
// dropSelfUseCombosWithUnknownKeys
// ============================================================================

describe('dropSelfUseCombosWithUnknownKeys', () => {
  const items: Item[] = [item('item_key')];
  const factIds = ['mut_fact', 'knotenkunde'];
  const outcome = (narr: string) => ({
    narration: { de: narr, en: narr },
    events: [],
  });

  it('passes through self with no useCombinations', () => {
    const self = playerSelf();
    const result = dropSelfUseCombosWithUnknownKeys(self, items, factIds);
    expect(result.drops).toEqual([]);
    expect(result.self).toBe(self);
  });

  it('keeps valid item-key combos', () => {
    const self = playerSelf({ useCombinations: { item_key: outcome('use') } });
    const result = dropSelfUseCombosWithUnknownKeys(self, items, factIds);
    expect(result.drops).toEqual([]);
    expect(result.self).toBe(self);
  });

  it('keeps valid knowledge:<factId> combos', () => {
    const self = playerSelf({
      useCombinations: { 'knowledge:mut_fact': outcome('reflect') },
    });
    const result = dropSelfUseCombosWithUnknownKeys(self, items, factIds);
    expect(result.drops).toEqual([]);
    expect(result.self).toBe(self);
  });

  it('drops combos referencing unknown items', () => {
    const self = playerSelf({
      useCombinations: { item_phantom: outcome('???'), item_key: outcome('use') },
    });
    const result = dropSelfUseCombosWithUnknownKeys(self, items, factIds);
    expect(result.drops).toEqual([
      { kind: 'self-usecombo-key-dropped', removedKey: 'item_phantom', reason: 'unknown-item' },
    ]);
    expect(Object.keys(result.self.useCombinations ?? {})).toEqual(['item_key']);
  });

  it('drops combos referencing unknown factIds', () => {
    const self = playerSelf({
      useCombinations: { 'knowledge:phantom_fact': outcome('???') },
    });
    const result = dropSelfUseCombosWithUnknownKeys(self, items, factIds);
    expect(result.drops).toEqual([
      {
        kind: 'self-usecombo-key-dropped',
        removedKey: 'knowledge:phantom_fact',
        reason: 'unknown-fact',
      },
    ]);
    expect(result.self.useCombinations).toBeUndefined();
  });

  it('removes useCombinations entirely when every key was dropped', () => {
    const self = playerSelf({ useCombinations: { item_phantom: outcome('???') } });
    const result = dropSelfUseCombosWithUnknownKeys(self, items, factIds);
    expect(result.self.useCombinations).toBeUndefined();
  });
});

// ============================================================================
// reconcileMapNpcPlacements — the Schorsch / hauses-vs-houses fix
// ============================================================================

describe('reconcileMapNpcPlacements', () => {
  const cast = (npcIds: string[]): BuildCastOutput =>
    ({
      npcs: npcIds.map((id) => npc(id, id.replace(/^npc_/, '').replace(/_/g, ' '))),
    }) as BuildCastOutput;

  const mapOut = (placements: Record<string, string>): BuildMapOutput =>
    ({
      locations: [],
      startLocationId: 'loc_start',
      npcPlacements: placements,
    }) as unknown as BuildMapOutput;

  it('passes exact-match placement keys through unchanged', () => {
    const c = cast(['npc_a', 'npc_b']);
    const m = mapOut({ npc_a: 'loc_1', npc_b: 'loc_2' });
    const result = reconcileMapNpcPlacements(c, m);
    expect(result.fixes).toEqual([]);
    expect(result.result.npcPlacements).toEqual({ npc_a: 'loc_1', npc_b: 'loc_2' });
  });

  it('renames a single-letter DE/EN orthography drift (hauses → houses)', () => {
    const c = cast(['npc_echo_des_hauses', 'der_waechter']);
    const m = mapOut({
      // LLM drift: deutsche "hauses" → englische "houses"
      npc_echo_des_houses: 'loc_innen',
      der_waechter: 'loc_aussen',
    });
    const result = reconcileMapNpcPlacements(c, m);
    expect(result.fixes).toHaveLength(1);
    expect(result.fixes[0]).toMatchObject({
      kind: 'npc-placement-key-renamed',
      from: 'npc_echo_des_houses',
      to: 'npc_echo_des_hauses',
      locationId: 'loc_innen',
    });
    expect(result.result.npcPlacements).toEqual({
      npc_echo_des_hauses: 'loc_innen',
      der_waechter: 'loc_aussen',
    });
  });

  it('renames umlaut drops (waechter ↔ wachter)', () => {
    const c = cast(['der_waechter']);
    const m = mapOut({ der_wachter: 'loc_wald' });
    const result = reconcileMapNpcPlacements(c, m);
    expect(result.fixes).toHaveLength(1);
    expect(result.result.npcPlacements).toEqual({ der_waechter: 'loc_wald' });
  });

  it('drops an unknown key with no plausible cast match', () => {
    const c = cast(['der_waechter', 'lumi_im_eis']);
    const m = mapOut({
      der_waechter: 'loc_wald',
      npc_voellig_anderer_charakter: 'loc_x',
    });
    const result = reconcileMapNpcPlacements(c, m);
    expect(result.fixes).toEqual([
      {
        kind: 'npc-placement-key-unknown',
        droppedKey: 'npc_voellig_anderer_charakter',
        locationId: 'loc_x',
      },
    ]);
    expect(Object.keys(result.result.npcPlacements)).toEqual(['der_waechter']);
  });

  it('does NOT overwrite when both the canonical AND a fuzzy variant are present', () => {
    // Edge case: the LLM listed the NPC twice, once correctly + once with a typo.
    // Keep the first-written canonical placement; drop the typo.
    const c = cast(['der_waechter']);
    const m = mapOut({
      der_waechter: 'loc_correct',
      der_wachter: 'loc_typo',
    });
    const result = reconcileMapNpcPlacements(c, m);
    expect(result.result.npcPlacements.der_waechter).toBe('loc_correct');
    expect(result.fixes.some((f) => f.kind === 'npc-placement-key-unknown')).toBe(true);
  });

  it('handles empty cast gracefully', () => {
    const c = cast([]);
    const m = mapOut({ npc_a: 'loc_1' });
    const result = reconcileMapNpcPlacements(c, m);
    expect(result.fixes).toHaveLength(1);
    expect(result.result.npcPlacements).toEqual({});
  });
});
