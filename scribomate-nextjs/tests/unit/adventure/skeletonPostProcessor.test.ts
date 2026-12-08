/**
 * skeletonPostProcessor — deterministic auto-fix tests.
 */
import { describe, it, expect } from 'vitest';
import { postProcessSkeleton } from '@/lib/services/adventure/skeletonPostProcessor';
import type {
  AdventureSkeleton,
  AdventureBeat,
  AdventureLocation,
  AdventureItem,
  AdventureNPC,
  Interactable,
} from '@/shared/types/adventure.types';

// ============================================================================
// Builders
// ============================================================================

const beat = (id: number, overrides: Partial<AdventureBeat> = {}): AdventureBeat => ({
  id,
  type: 'OBSTACLE',
  title: { de: `B${id}`, en: `B${id}` },
  summary: { de: '...', en: '...' },
  completionCriteria: 'done',
  completion: { kind: 'all-of', triggers: [] },
  ...overrides,
});

const loc = (id: string, overrides: Partial<AdventureLocation> = {}): AdventureLocation => ({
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
  dialogueHints: { de: '', en: '' },
  initialStatus: 'neutral',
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
// 1. ID reconciliation
// ============================================================================

describe('postProcessSkeleton — ID reconciliation', () => {
  it('rewrites a substring-mismatched npcId in npc-status trigger', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'HELP',
          completion: { kind: 'npc-status', npcId: 'npc_holm', status: 'friendly' },
        }),
      ],
      npcs: [npc('npc_kapitaen_holm')],
      locations: [loc('loc_start', { npcIds: ['npc_kapitaen_holm'] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    // The trigger rename is the key fix; npc-status-materialised may also
    // fire because nothing in the skeleton flips the NPC to friendly,
    // which is unrelated to the rename behaviour under test.
    expect(fixes).toContainEqual(
      { kind: 'id-renamed-in-trigger', beatId: 2, field: 'npcId', from: 'npc_holm', to: 'npc_kapitaen_holm' },
    );
    const t = out.beats[1].completion as { kind: string; npcId: string };
    expect(t.npcId).toBe('npc_kapitaen_holm');
  });

  it('rewrites a typo-distance match (Levenshtein ≤ 3)', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'OBSTACLE',
          completion: { kind: 'has-item', itemIds: ['item_schluessl'] },
        }),
      ],
      items: [item('item_schluessel')],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes[0]).toMatchObject({
      kind: 'id-renamed-in-trigger',
      field: 'itemId',
      from: 'item_schluessl',
      to: 'item_schluessel',
    });
    const t = out.beats[1].completion as { kind: string; itemIds: string[] };
    expect(t.itemIds).toEqual(['item_schluessel']);
  });

  it('leaves the trigger alone when no plausible match exists', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'OBSTACLE',
          completion: { kind: 'has-item', itemIds: ['item_pony'] },
        }),
      ],
      items: [item('item_skateboard')],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes).toEqual([]);
  });

  it('recurses into all-of / any-of composites', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'HELP',
          completion: {
            kind: 'any-of',
            triggers: [
              { kind: 'npc-status', npcId: 'npc_holm', status: 'friendly' },
              { kind: 'has-item', itemIds: ['item_pass'] },
            ],
          },
        }),
      ],
      npcs: [npc('npc_kapitaen_holm')],
      locations: [loc('loc_start', { npcIds: ['npc_kapitaen_holm'] })],
      items: [item('item_pass')],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'id-renamed-in-trigger' && f.field === 'npcId')).toBe(true);
  });

  it('rewrites combat-won opponentNpcId mismatch', () => {
    const s = skeleton({
      beats: [
        beat(1, {
          type: 'COMBAT',
          completion: { kind: 'combat-won', opponentNpcId: 'npc_wachter' },
        }),
      ],
      npcs: [npc('npc_waechter_des_vergessens')],
      locations: [loc('loc_start', { npcIds: ['npc_waechter_des_vergessens'] })],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'id-renamed-in-trigger' && f.field === 'opponentNpcId')).toBe(true);
  });
});

// ============================================================================
// 2. Pickupable fix
// ============================================================================

describe('postProcessSkeleton — pickupable fix', () => {
  it('flips pickupable=false to true when item is in has-item trigger and no inventoryAdd reaches it', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { completion: { kind: 'has-item', itemIds: ['item_x'] } }),
      ],
      items: [item('item_x', { pickupable: false })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual({ kind: 'item-pickupable-set', itemId: 'item_x' });
    expect(out.items[0].pickupable).toBe(true);
  });

  it('leaves pickupable=false alone when an interactable inventoryAdd already grants the item', () => {
    const interactable: Interactable = {
      id: 'ix_chest',
      name: { de: 'Kiste', en: 'Chest' },
      look: { llmFallback: true as const },
      dare: {
        kind: 'dice',
        difficulty: 'easy',
        onSuccess: { events: [{ type: 'inventoryAdd', itemId: 'item_x' }] },
        onPartial: { events: [] },
        onFail: { events: [] },
        recoveryOnFail: { activatesInteractableIds: [] },
      },
      tier: 'chain',
      defaultGateMessage: { de: '.', en: '.' },
    };
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { completion: { kind: 'has-item', itemIds: ['item_x'] } }),
      ],
      items: [item('item_x', { pickupable: false })],
      locations: [loc('loc_start', { interactables: [interactable] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'item-pickupable-set')).toBe(false);
    expect(out.items[0].pickupable).toBe(false);
  });

  it('does not touch items that no has-item trigger references', () => {
    const s = skeleton({
      items: [item('item_reward', { pickupable: false, purpose: 'reward' })],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes).toEqual([]);
  });
});

// ============================================================================
// 2b. Orphan-Marker auto-injection (Emily Tee regression)
// ============================================================================

describe('postProcessSkeleton — orphan item marker injection', () => {
  it('injects a marker into the first interactable when no narration mentions the item', () => {
    const teakettle: Interactable = {
      id: 'ix_teekanne',
      name: { de: 'Teekanne', en: 'Teakettle' },
      look: { text: { de: 'Dampf steigt auf.', en: 'Steam rises.' } },
      tier: 'chain',
      defaultGateMessage: { de: '...', en: '...' },
    };
    const s = skeleton({
      locations: [loc('loc_kueche', { interactables: [teakettle] })],
      startLocationId: 'loc_kueche',
      items: [item('item_tea', { initialLocation: 'loc_kueche' })],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_tea'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual({
      kind: 'item-marker-injected',
      itemId: 'item_tea',
      locationId: 'loc_kueche',
      interactableId: 'ix_teekanne',
    });
    const ix = out.locations[0].interactables[0];
    const lookText = (ix.look as { text: { de: string } }).text.de;
    expect(lookText).toContain('[[item_tea|');
    expect(lookText).toContain('Dampf steigt auf.');  // preserves original
  });

  it('does NOT inject when an existing interactable already markers the item', () => {
    const teakettle: Interactable = {
      id: 'ix_teekanne',
      name: { de: 'Teekanne' },
      look: { text: { de: 'Daneben dampft [[item_tea|Tee]].' } },
      tier: 'chain',
      defaultGateMessage: { de: '...' },
    };
    const s = skeleton({
      locations: [loc('loc_kueche', { interactables: [teakettle] })],
      startLocationId: 'loc_kueche',
      items: [item('item_tea', { initialLocation: 'loc_kueche' })],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_tea'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.find((f) => f.kind === 'item-marker-injected')).toBeUndefined();
  });

  it('skips NPC-held items (no narration marker needed)', () => {
    const s = skeleton({
      locations: [loc('loc_start', { npcIds: ['npc_merchant'] })],
      npcs: [npc('npc_merchant')],
      items: [item('item_gold', { initialLocation: 'npc:npc_merchant' })],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_gold'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.find((f) => f.kind === 'item-marker-injected')).toBeUndefined();
  });

  it('skips when the location has no interactables (validator will flag separately)', () => {
    const s = skeleton({
      locations: [loc('loc_empty', { interactables: [] })],
      startLocationId: 'loc_empty',
      items: [item('item_orphan', { initialLocation: 'loc_empty' })],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_orphan'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.find((f) => f.kind === 'item-marker-injected')).toBeUndefined();
  });
});

// ============================================================================
// 2c. Circular-knowledge-combo drop (Emily Quietsche-Ente regression)
// ============================================================================

describe('postProcessSkeleton — circular knowledge combo drop', () => {
  it('drops a knowledge:X combo whose only outcome is knowledgeGained{X}', () => {
    const mirror: Interactable = {
      id: 'ix_spiegel',
      name: { de: 'Spiegel' },
      look: { text: { de: 'Beschlagener Spiegel.' } },
      tier: 'chain',
      defaultGateMessage: { de: '...' },
      useCombinations: {
        'knowledge:fact_geheimes_versteck': {
          narration: { de: 'Du wischst den Spiegel ab.' },
          events: [
            { type: 'knowledgeGained', factId: 'fact_geheimes_versteck', summary: { de: '...' } },
          ],
        },
      },
    };
    const s = skeleton({
      locations: [loc('loc_bad', { interactables: [mirror] })],
      startLocationId: 'loc_bad',
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { type: 'RESOLUTION', completion: { kind: 'has-knowledge', factIds: ['fact_geheimes_versteck'] } }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual({
      kind: 'circular-knowledge-combo-dropped',
      interactableId: 'ix_spiegel',
      factId: 'fact_geheimes_versteck',
      locationId: 'loc_bad',
    });
    const ix = out.locations[0].interactables[0];
    expect(ix.useCombinations).toBeUndefined();
  });

  it('keeps a knowledge:X combo when it ALSO emits a useful side-effect', () => {
    const drain: Interactable = {
      id: 'ix_abfluss',
      name: { de: 'Abfluss' },
      look: { text: { de: 'Ein Abfluss.' } },
      tier: 'chain',
      defaultGateMessage: { de: '...' },
      useCombinations: {
        'knowledge:fact_geheimes_versteck': {
          narration: { de: 'Du fischst im Abfluss.' },
          events: [
            // Side-effect: gives the player an item. Even with a redundant
            // knowledgeGained the combo is still valuable.
            { type: 'inventoryAdd', itemId: 'item_ente' },
            { type: 'knowledgeGained', factId: 'fact_geheimes_versteck', summary: { de: '...' } },
          ],
        },
      },
    };
    const s = skeleton({
      locations: [loc('loc_bad', { interactables: [drain] })],
      startLocationId: 'loc_bad',
      items: [item('item_ente', { initialLocation: 'loc_bad' })],
      beats: [
        beat(1, { type: 'HOOK', completion: { kind: 'has-item', itemIds: ['item_ente'] } }),
        beat(2, { type: 'RESOLUTION' }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.find((f) => f.kind === 'circular-knowledge-combo-dropped')).toBeUndefined();
  });

  it('does not touch item-key combos (only knowledge:X is gated)', () => {
    const altar: Interactable = {
      id: 'ix_altar',
      name: { de: 'Altar' },
      look: { text: { de: 'Ein Altar.' } },
      tier: 'chain',
      defaultGateMessage: { de: '...' },
      useCombinations: {
        item_kristall: {
          narration: { de: 'Du legst den Kristall ab.' },
          events: [
            { type: 'knowledgeGained', factId: 'fact_offenbarung', summary: { de: '...' } },
          ],
        },
      },
    };
    const s = skeleton({
      locations: [loc('loc_h', { interactables: [altar] })],
      startLocationId: 'loc_h',
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { type: 'RESOLUTION', completion: { kind: 'has-knowledge', factIds: ['fact_offenbarung'] } }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.find((f) => f.kind === 'circular-knowledge-combo-dropped')).toBeUndefined();
  });
});

// ============================================================================
// 3. Fact materialisation
// ============================================================================

describe('postProcessSkeleton — orphan fact materialisation', () => {
  it('attaches knowledgeGained to an existing interactable when the factId is orphan', () => {
    const interactable: Interactable = {
      id: 'ix_book',
      name: { de: 'Buch', en: 'Book' },
      look: { llmFallback: true as const },
      useCombinations: {
        item_glass: {
          events: [{ type: 'inventoryAdd', itemId: 'item_glass' }],
        },
      },
      tier: 'chain',
      defaultGateMessage: { de: '.', en: '.' },
    };
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { completion: { kind: 'has-knowledge', factIds: ['fact_truth'] } }),
      ],
      locations: [loc('loc_start', { interactables: [interactable] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual({
      kind: 'fact-materialised',
      factId: 'fact_truth',
      viaInteractableId: 'ix_book',
    });
    const events = out.locations[0].interactables[0].useCombinations!.item_glass.events as Array<{ type: string; factId?: string }>;
    expect(events.some((e) => e.type === 'knowledgeGained' && e.factId === 'fact_truth')).toBe(true);
  });

  it('creates a lore_marker interactable when no candidate interactable exists', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { completion: { kind: 'has-knowledge', factIds: ['fact_orphan'] } }),
      ],
      // No interactables in any location
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual({
      kind: 'fact-materialised',
      factId: 'fact_orphan',
      viaInteractableId: 'lore_marker_fact_orphan',
    });
    const startLoc = out.locations.find((l) => l.id === 'loc_start')!;
    expect(startLoc.interactables.some((ix) => ix.id === 'lore_marker_fact_orphan')).toBe(true);
  });

  it('does nothing when the factId is already emitted somewhere', () => {
    const interactable: Interactable = {
      id: 'ix_already',
      name: { de: 'x', en: 'x' },
      look: { llmFallback: true as const },
      dare: {
        kind: 'dice',
        difficulty: 'easy',
        onSuccess: { events: [{ type: 'knowledgeGained', factId: 'fact_truth', summary: { de: '', en: '' } }] },
        onPartial: { events: [] },
        onFail: { events: [] },
        recoveryOnFail: { activatesInteractableIds: [] },
      },
      tier: 'chain',
      defaultGateMessage: { de: '.', en: '.' },
    };
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { completion: { kind: 'has-knowledge', factIds: ['fact_truth'] } }),
      ],
      locations: [loc('loc_start', { interactables: [interactable] })],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'fact-materialised')).toBe(false);
  });
});

// ============================================================================
// End-to-end: orphan-NPC trigger + orphan-fact + pickupable=false combined
// ============================================================================

describe('postProcessSkeleton — combined fixes', () => {
  it('applies all three fix kinds in one pass when relevant', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'CLIMAX',
          completion: {
            kind: 'all-of',
            triggers: [
              { kind: 'npc-status', npcId: 'npc_holm', status: 'friendly' },
              { kind: 'has-item', itemIds: ['item_kompass'] },
              { kind: 'has-knowledge', factIds: ['fact_final'] },
            ],
          },
        }),
      ],
      npcs: [npc('npc_kapitaen_holm')],
      locations: [loc('loc_start', { npcIds: ['npc_kapitaen_holm'] })],
      items: [item('item_kompass', { pickupable: false })],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'id-renamed-in-trigger' && f.field === 'npcId')).toBe(true);
    expect(fixes.some((f) => f.kind === 'item-pickupable-set' && f.itemId === 'item_kompass')).toBe(true);
    expect(fixes.some((f) => f.kind === 'fact-materialised' && f.factId === 'fact_final')).toBe(true);
  });
});

// ============================================================================
// 5. Item-in-gated-location auto-fix
// ============================================================================

describe('postProcessSkeleton — moves item out of gated location', () => {
  it('moves an item needed for beat N out of a location that opens at beat N', () => {
    const s = skeleton({
      locations: [
        loc('loc_start'),
        loc('loc_gate', { requiredBeatId: 3 }),
      ],
      items: [
        item('item_key', { requiredForBeat: 3, initialLocation: 'loc_gate' }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual({
      kind: 'item-moved-out-of-gate',
      itemId: 'item_key',
      from: 'loc_gate',
      to: 'loc_start',
      itemBeat: 3,
      locationGate: 3,
    });
    expect(out.items.find((i) => i.id === 'item_key')!.initialLocation).toBe('loc_start');
  });

  it('moves an item needed for beat N out of a location that opens later (N+1)', () => {
    const s = skeleton({
      locations: [
        loc('loc_start'),
        loc('loc_far', { requiredBeatId: 5 }),
      ],
      items: [
        item('item_key', { requiredForBeat: 3, initialLocation: 'loc_far' }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'item-moved-out-of-gate' && f.itemId === 'item_key')).toBe(true);
    expect(out.items.find((i) => i.id === 'item_key')!.initialLocation).toBe('loc_start');
  });

  it('does NOT move an item whose location opens before its required beat', () => {
    const s = skeleton({
      locations: [
        loc('loc_start'),
        loc('loc_mid', { requiredBeatId: 2 }),
      ],
      items: [
        item('item_key', { requiredForBeat: 4, initialLocation: 'loc_mid' }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'item-moved-out-of-gate')).toBe(false);
    expect(out.items[0].initialLocation).toBe('loc_mid');
  });

  it('moves a start-beat item from a non-start location to the start location', () => {
    const s = skeleton({
      startBeatId: 1,
      locations: [
        loc('loc_start'),
        loc('loc_other'),
      ],
      items: [
        item('item_leash', { requiredForBeat: 1, initialLocation: 'loc_other' }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) =>
      f.kind === 'item-moved-out-of-gate' &&
      f.itemId === 'item_leash' &&
      f.to === 'loc_start',
    )).toBe(true);
    expect(out.items.find((i) => i.id === 'item_leash')?.initialLocation).toBe('loc_start');
  });

  it('leaves a start-beat item already at the start location alone', () => {
    const s = skeleton({
      startBeatId: 1,
      items: [
        item('item_leash', { requiredForBeat: 1, initialLocation: 'loc_start' }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'item-moved-out-of-gate' && f.itemId === 'item_leash')).toBe(false);
  });
});

// ============================================================================
// 5b. Combat-arena ungating — sister fix to item-moved-out-of-gate, for
//     opponent NPCs locked behind their own combat beat's gate.
// ============================================================================

describe('postProcessSkeleton — ungates combat-arena location', () => {
  // Helper for combat beats — combat() builder is local to this describe
  // so we don't have to import the CombatBeat type at the top.
  const combat = (id: number, opponentNpcId: string): AdventureBeat =>
    ({
      ...beat(id),
      type: 'COMBAT',
      opponentNpcId,
      requiredSuccesses: 2,
      maxAttempts: 5,
      difficulty: 'medium',
      completion: { kind: 'combat-won', opponentNpcId },
    }) as unknown as AdventureBeat;

  it('drops the gate on an opponent location locked above the combat beat', () => {
    // Reproduces 2026-05-20 SELF-CAPABLE drift: build-map placed
    // grimmiger_dachs in loc_dachsbau with requiredBeatId=5, but beat 4
    // is the COMBAT against him. The arena must be open AT the combat
    // beat, so we lower the gate to that beat's id (a re-roll would also
    // work but burns minutes for what is a deterministic fix).
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { type: 'DISCOVERY' }),
        beat(3, { type: 'OBSTACLE' }),
        combat(4, 'npc_dragon'),
        beat(5, { type: 'RESOLUTION' }),
      ],
      npcs: [npc('npc_dragon')],
      locations: [
        loc('loc_start'),
        loc('loc_lair', {
          requiredBeatId: 5,
          npcIds: ['npc_dragon'],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes).toContainEqual(
      expect.objectContaining({
        kind: 'combat-arena-ungated',
        opponentNpcId: 'npc_dragon',
        locationId: 'loc_lair',
        beatId: 4,
        fromGate: 5,
        toGate: 4,
      }),
    );
    const lair = out.locations.find((l) => l.id === 'loc_lair')!;
    expect(lair.requiredBeatId).toBe(4);
  });

  it('leaves the gate alone when it matches the combat beat (legal case)', () => {
    const s = skeleton({
      beats: [beat(1, { type: 'HOOK' }), combat(2, 'npc_dragon')],
      npcs: [npc('npc_dragon')],
      locations: [
        loc('loc_start'),
        loc('loc_lair', { requiredBeatId: 2, npcIds: ['npc_dragon'] }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'combat-arena-ungated')).toBe(false);
  });

  it('leaves the gate alone when the location opens before the combat beat', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, { type: 'DISCOVERY' }),
        combat(3, 'npc_dragon'),
      ],
      npcs: [npc('npc_dragon')],
      locations: [
        loc('loc_start'),
        loc('loc_lair', { requiredBeatId: 2, npcIds: ['npc_dragon'] }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'combat-arena-ungated')).toBe(false);
  });

  it('leaves an ungated opponent location alone', () => {
    const s = skeleton({
      beats: [beat(1, { type: 'HOOK' }), combat(2, 'npc_dragon')],
      npcs: [npc('npc_dragon')],
      locations: [
        loc('loc_start'),
        loc('loc_lair', { npcIds: ['npc_dragon'] }), // no gate
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'combat-arena-ungated')).toBe(false);
  });

  it('materialises an orphan npc-status trigger by attaching to an interactable', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'HELP',
          completion: { kind: 'npc-status', npcId: 'npc_holm', status: 'friendly' },
        }),
      ],
      npcs: [npc('npc_holm', { initialStatus: 'neutral' })],
      locations: [
        loc('loc_start', {
          npcIds: ['npc_holm'],
          interactables: [
            {
              id: 'ix_letter',
              name: { de: 'Brief', en: 'Letter' },
              look: { text: { de: '.', en: '.' } },
              useCombinations: {
                item_token: { events: [] },
              },
              tier: 'chain',
              defaultGateMessage: { de: '.', en: '.' },
            },
          ],
        }),
      ],
      items: [item('item_token', { requiredForBeat: undefined })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) =>
      f.kind === 'npc-status-materialised' &&
      f.npcId === 'npc_holm' &&
      f.status === 'friendly',
    )).toBe(true);
    // Verify the event was actually attached
    const ix = out.locations[0].interactables[0];
    const events = ix.useCombinations!.item_token.events;
    expect(events.some((e: unknown) => {
      const evt = e as { type?: string; npcId?: string; status?: string };
      return evt.type === 'npcStatusChange' && evt.npcId === 'npc_holm' && evt.status === 'friendly';
    })).toBe(true);
  });

  it('leaves an npc-status trigger alone when initialStatus already matches', () => {
    const s = skeleton({
      beats: [
        beat(1, { type: 'HOOK' }),
        beat(2, {
          type: 'RESOLUTION',
          completion: { kind: 'npc-status', npcId: 'npc_friendly', status: 'friendly' },
        }),
      ],
      npcs: [npc('npc_friendly', { initialStatus: 'friendly' })],
      locations: [loc('loc_start', { npcIds: ['npc_friendly'] })],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'npc-status-materialised')).toBe(false);
  });

  it('downgrades an easter-egg interactable without action to flavor', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', {
          interactables: [
            {
              id: 'ix_nest',
              name: { de: 'Vogelnest', en: 'Birds nest' },
              look: { text: { de: 'Ein altes Vogelnest.', en: 'An old nest.' } },
              tier: 'easter-egg',
              defaultGateMessage: { de: '.', en: '.' },
            },
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) =>
      f.kind === 'interactable-tier-downgraded' &&
      f.interactableId === 'ix_nest' &&
      f.to === 'flavor',
    )).toBe(true);
    expect(out.locations[0].interactables[0].tier).toBe('flavor');
  });

  it('leaves an easter-egg with useCombinations alone', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', {
          interactables: [
            {
              id: 'ix_chest',
              name: { de: 'Truhe', en: 'Chest' },
              look: { text: { de: '.', en: '.' } },
              tier: 'easter-egg',
              useCombinations: { item_x: { events: [] } },
              defaultGateMessage: { de: '.', en: '.' },
            },
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'interactable-tier-downgraded')).toBe(false);
    expect(out.locations[0].interactables[0].tier).toBe('easter-egg');
  });

  it('leaves NPC-held items alone (npc: prefix)', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', { npcIds: ['npc_holder'] }),
        loc('loc_gate', { requiredBeatId: 3, npcIds: [] }),
      ],
      npcs: [npc('npc_holder')],
      items: [
        item('item_key', {
          requiredForBeat: 3,
          initialLocation: 'npc:npc_holder',
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'item-moved-out-of-gate')).toBe(false);
    const itemKey = out.items.find((i) => i.id === 'item_key');
    expect(itemKey?.initialLocation).toBe('npc:npc_holder');
  });
});

// ============================================================================
// 8. Inline-mention marker sanitisation
// ============================================================================

describe('postProcessSkeleton — sanitiseSkeletonMentionMarkers', () => {
  const interactable = (id: string, overrides: Partial<Interactable> = {}): Interactable => ({
    id,
    name: { de: id, en: id },
    look: { text: { de: '', en: '' } },
    tier: 'flavor',
    defaultGateMessage: { de: '', en: '' },
    ...overrides,
  });

  it('leaves valid markers in look.text untouched', () => {
    const s = skeleton({
      items: [item('item_key')],
      locations: [
        loc('loc_start', {
          interactables: [
            interactable('ix_box', {
              look: {
                text: {
                  de: 'Eine Kiste mit einem [[item_key|alten Schlüssel]] daneben.',
                  en: 'A box with an [[item_key|old key]] next to it.',
                },
              },
            }),
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'invalid-mention-marker-stripped')).toBe(false);
    const ix = out.locations[0].interactables[0];
    if (!('text' in ix.look)) throw new Error('look.text expected');
    expect(ix.look.text.de).toContain('[[item_key|alten Schlüssel]]');
  });

  it('strips invalid markers but keeps the display text', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', {
          interactables: [
            interactable('ix_box', {
              look: {
                text: {
                  de: 'Eine Kiste mit einem [[hallucinated_id|alten Schlüssel]] daneben.',
                  en: 'A box.',
                },
              },
            }),
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    const stripped = fixes.filter((f) => f.kind === 'invalid-mention-marker-stripped');
    expect(stripped).toHaveLength(1);
    expect(stripped[0]).toMatchObject({
      entityKind: 'interactable',
      entityId: 'ix_box',
      field: 'look.text.de',
      invalidId: 'hallucinated_id',
    });
    const ix = out.locations[0].interactables[0];
    if (!('text' in ix.look)) throw new Error('look.text expected');
    expect(ix.look.text.de).toBe('Eine Kiste mit einem alten Schlüssel daneben.');
  });

  it('sanitises defaultGateMessage', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', {
          interactables: [
            interactable('ix_wind', {
              defaultGateMessage: {
                de: 'Der Wind rauscht weiter, ohne [[invented|dich]] zu beachten.',
                en: 'The wind keeps rustling.',
              },
            }),
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(
      fixes.some(
        (f) =>
          f.kind === 'invalid-mention-marker-stripped' &&
          f.field === 'defaultGateMessage.de',
      ),
    ).toBe(true);
    expect(out.locations[0].interactables[0].defaultGateMessage.de).toBe(
      'Der Wind rauscht weiter, ohne dich zu beachten.',
    );
  });

  it('sanitises dare narrations recursively', () => {
    const s = skeleton({
      items: [item('item_key')],
      locations: [
        loc('loc_start', {
          interactables: [
            interactable('ix_chest', {
              tier: 'chain',
              dare: {
                kind: 'dice',
                difficulty: 'easy',
                onSuccess: {
                  narration: {
                    de: 'Klick! Der [[item_key|alte Schlüssel]] passt.',
                    en: 'Click! The [[item_key|old key]] fits.',
                  },
                  events: [],
                },
                onPartial: {
                  narration: {
                    de: 'Du suchst nach dem [[bogus|magischen Wort]].',
                    en: 'You search.',
                  },
                  events: [],
                },
                onFail: { events: [] },
                recoveryOnFail: { activatesInteractableIds: [] },
              },
            }),
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    const stripped = fixes.filter((f) => f.kind === 'invalid-mention-marker-stripped');
    expect(stripped).toHaveLength(1);
    expect(stripped[0]).toMatchObject({
      field: 'dare.onPartial.narration.de',
      invalidId: 'bogus',
    });
    const ix = out.locations[0].interactables[0];
    expect(ix.dare?.onSuccess.narration?.de).toContain('[[item_key|alte Schlüssel]]');
    expect(ix.dare?.onPartial.narration?.de).toBe('Du suchst nach dem magischen Wort.');
  });

  it('PLAYER_SELF_TARGET_ID is always considered valid', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', {
          interactables: [
            interactable('ix_mirror', {
              look: {
                text: {
                  de: 'Du siehst dich selbst — [[__player_self__|du selbst]] starrst dich an.',
                  en: 'You see yourself.',
                },
              },
            }),
          ],
        }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.some((f) => f.kind === 'invalid-mention-marker-stripped')).toBe(false);
    const ix = out.locations[0].interactables[0];
    if (!('text' in ix.look)) throw new Error('look.text expected');
    expect(ix.look.text.de).toContain('[[__player_self__|du selbst]]');
  });

  it('sanitises playerSelf look.text', () => {
    const s = skeleton({
      playerSelf: {
        name: { de: 'Lukas', en: 'Lucas' },
        look: {
          text: {
            de: 'Du atmest tief. Die [[invalid|alte Sorge]] sitzt noch tief.',
            en: 'You breathe deep.',
          },
        },
      },
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    const stripped = fixes.filter((f) => f.kind === 'invalid-mention-marker-stripped');
    expect(stripped).toHaveLength(1);
    expect(stripped[0]).toMatchObject({
      entityKind: 'playerSelf',
      entityId: '__player_self__',
      field: 'look.text.de',
    });
    expect(out.playerSelf.look.text.de).toBe('Du atmest tief. Die alte Sorge sitzt noch tief.');
  });
});

// ============================================================================
// 11. Protagonist-NPC drop
// ============================================================================

describe('postProcessSkeleton — protagonist-npc-dropped', () => {
  const PROTAGONIST_BOOK_ID = '00000000-0000-4000-8000-000000000403';

  it('drops an NPC whose id equals playerSelf.bookEntityId', () => {
    const s = skeleton({
      playerSelf: {
        name: { de: 'Bodo', en: 'Bodo' },
        look: { text: { de: '', en: '' } },
        bookEntityId: PROTAGONIST_BOOK_ID,
      },
      npcs: [
        npc(PROTAGONIST_BOOK_ID, { bookEntityId: PROTAGONIST_BOOK_ID }),
        npc('frau_federkiel', { bookEntityId: 'other-book-entity' }),
      ],
      locations: [loc('loc_start', { npcIds: [PROTAGONIST_BOOK_ID, 'frau_federkiel'] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    const drops = fixes.filter((f) => f.kind === 'protagonist-npc-dropped');
    expect(drops).toHaveLength(1);
    expect(drops[0]).toMatchObject({
      kind: 'protagonist-npc-dropped',
      npcId: PROTAGONIST_BOOK_ID,
      bookEntityId: PROTAGONIST_BOOK_ID,
    });
    expect(out.npcs.map((n) => n.id)).toEqual(['frau_federkiel']);
    expect(out.locations[0].npcIds).toEqual(['frau_federkiel']);
  });

  it('drops an NPC whose bookEntityId matches even when id is a slug', () => {
    const s = skeleton({
      playerSelf: {
        name: { de: 'Bodo', en: 'Bodo' },
        look: { text: { de: '', en: '' } },
        bookEntityId: PROTAGONIST_BOOK_ID,
      },
      npcs: [npc('npc_bodo_alt', { bookEntityId: PROTAGONIST_BOOK_ID })],
      locations: [loc('loc_start', { npcIds: ['npc_bodo_alt'] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.filter((f) => f.kind === 'protagonist-npc-dropped')).toHaveLength(1);
    expect(out.npcs).toHaveLength(0);
    expect(out.locations[0].npcIds).toEqual([]);
  });

  it('is a no-op when playerSelf has no bookEntityId', () => {
    const s = skeleton({
      playerSelf: {
        name: { de: 'Anon', en: 'Anon' },
        look: { text: { de: '', en: '' } },
      },
      npcs: [npc('npc_bodo')],
      locations: [loc('loc_start', { npcIds: ['npc_bodo'] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.filter((f) => f.kind === 'protagonist-npc-dropped')).toHaveLength(0);
    expect(out.npcs).toHaveLength(1);
  });

  it('is a no-op when no NPC matches the protagonist identity', () => {
    const s = skeleton({
      playerSelf: {
        name: { de: 'Bodo', en: 'Bodo' },
        look: { text: { de: '', en: '' } },
        bookEntityId: PROTAGONIST_BOOK_ID,
      },
      npcs: [npc('frau_federkiel', { bookEntityId: 'other-book-entity' })],
      locations: [loc('loc_start', { npcIds: ['frau_federkiel'] })],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(fixes.filter((f) => f.kind === 'protagonist-npc-dropped')).toHaveLength(0);
    expect(out.npcs).toHaveLength(1);
    expect(out.locations[0].npcIds).toEqual(['frau_federkiel']);
  });
});
