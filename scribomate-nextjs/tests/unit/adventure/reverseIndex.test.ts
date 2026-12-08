/**
 * Reverse-Index — maps "state-mutation target" → list of action sources that
 * deliver it. Covers all canned event sources in the skeleton tree:
 *   - item.initial (TAKE or TALK-to-NPC)
 *   - interactable.useCombinations
 *   - interactable.dare branches (onSuccess/onPartial/onFail)
 *   - playerSelf.useCombinations (item-id + "knowledge:<factId>" keys)
 *   - playerSelf.dares branches
 *   - playerSelf.talkSeeds.revealsKnowledge
 *   - combat-win (NPC → defeated)
 */
import { describe, it, expect } from 'vitest';
import { buildReverseIndex } from '@/lib/services/adventure/walkthroughEngine';
import type {
  AdventureBeat,
  AdventureSkeleton,
  CombatBeat,
} from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';

// ============================================================================
// Builders
// ============================================================================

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

// ============================================================================
// Tests
// ============================================================================

describe('buildReverseIndex — item initial placement', () => {
  it('TAKE source when item lives in a location', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '...' },
          npcIds: [],
          connectionIds: [],
          // Marker present → TAKE source indexed (UI-reachable)
          interactables: [{
            id: 'ix_pile',
            name: { de: 'Haufen' },
            look: { text: { de: 'Hier liegt [[sword|ein Schwert]].' } },
            tier: 'flavor',
            defaultGateMessage: { de: '...' },
          }],
          biome: 'plains',
        },
      ],
      items: [
        {
          id: 'sword',
          name: { de: 'Schwert' },
          description: { de: '...' },
          purpose: 'critical',
          pickupable: true,
          initialLocation: 'loc_a',
        },
      ],
    });
    const idx = buildReverseIndex(sk);
    const srcs = idx.itemSources.get('sword');
    expect(srcs).toBeDefined();
    expect(srcs).toHaveLength(1);
    expect(srcs![0]).toMatchObject({
      verb: 'TAKE',
      targetId: 'sword',
      source: 'item.initial',
      isSafe: true,
      locationId: 'loc_a',
    });
  });

  it('TALK source when item is held by an NPC', () => {
    const sk = baseSkeleton({
      npcs: [{ id: 'merchant', name: { de: 'Händler' }, role: { de: 'Verkäufer' }, dialogueHints: { de: '' }, initialStatus: 'neutral' }],
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '...' },
          npcIds: ['merchant'],
          connectionIds: [],
          interactables: [],
          biome: 'plains',
        },
      ],
      items: [
        {
          id: 'gold',
          name: { de: 'Gold' },
          description: { de: '...' },
          purpose: 'critical',
          pickupable: true,
          initialLocation: 'npc:merchant',
        },
      ],
    });
    const idx = buildReverseIndex(sk);
    const srcs = idx.itemSources.get('gold');
    expect(srcs).toHaveLength(1);
    expect(srcs![0]).toMatchObject({
      verb: 'TALK',
      targetId: 'merchant',
      source: 'item.initial',
      isSafe: true,
      locationId: 'loc_a',
    });
  });

  it('skips non-pickupable items', () => {
    const sk = baseSkeleton({
      items: [
        {
          id: 'wall',
          name: { de: 'Wand' },
          description: { de: '...' },
          purpose: 'optional',
          pickupable: false,
          initialLocation: 'loc_a',
        },
      ],
    });
    const idx = buildReverseIndex(sk);
    expect(idx.itemSources.get('wall')).toBeUndefined();
  });
});

describe('buildReverseIndex — interactable useCombinations', () => {
  it('emits item/fact/npc-status sources for canned outcome events', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '...' },
          npcIds: [],
          connectionIds: [],
          biome: 'plains',
          interactables: [
            {
              id: 'altar',
              name: { de: 'Altar' },
              look: { text: { de: '...' } },
              tier: 'chain',
              defaultGateMessage: { de: '...' },
              useCombinations: {
                gem: {
                  events: [
                    { type: 'inventoryAdd', itemId: 'reward_token' },
                    { type: 'knowledgeGained', factId: 'altar_active', summary: { de: '...' } },
                    { type: 'npcStatusChange', npcId: 'guardian', status: 'friendly' },
                  ],
                },
              },
            },
          ],
        },
      ],
    });
    const idx = buildReverseIndex(sk);
    expect(idx.itemSources.get('reward_token')).toHaveLength(1);
    expect(idx.factSources.get('altar_active')).toHaveLength(1);
    expect(idx.npcStatusSources.get('guardian:friendly')).toHaveLength(1);
    const src = idx.itemSources.get('reward_token')![0];
    expect(src).toMatchObject({
      verb: 'USE',
      targetId: 'altar',
      secondaryTargetId: 'gem',
      isSafe: true,
      source: 'interactable.use',
      locationId: 'loc_a',
    });
  });
});

describe('buildReverseIndex — DARE branches', () => {
  it('indexes onSuccess / onPartial / onFail with outcomeBranch', () => {
    const sk = baseSkeleton({
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A' },
          description: { de: '...' },
          npcIds: [],
          connectionIds: [],
          biome: 'plains',
          interactables: [
            {
              id: 'cliff',
              name: { de: 'Klippe' },
              look: { text: { de: '...' } },
              tier: 'chain',
              defaultGateMessage: { de: '...' },
              dare: {
                kind: 'dice',
                difficulty: 'medium',
                onSuccess: { events: [{ type: 'inventoryAdd', itemId: 'feather' }] },
                onPartial: { events: [{ type: 'knowledgeGained', factId: 'half_climb', summary: { de: '' } }] },
                onFail: { events: [{ type: 'moodChange', mood: 'tense' }] },
                recoveryOnFail: { activatesInteractableIds: [] },
              },
            },
          ],
        },
      ],
    });
    const idx = buildReverseIndex(sk);
    const featherSrcs = idx.itemSources.get('feather')!;
    expect(featherSrcs).toHaveLength(1);
    expect(featherSrcs[0]).toMatchObject({
      verb: 'DARE',
      targetId: 'cliff',
      source: 'interactable.dare',
      isSafe: false,
      outcomeBranch: 'success',
    });
    const halfSrcs = idx.factSources.get('half_climb')!;
    expect(halfSrcs[0].outcomeBranch).toBe('partial');
  });
});

describe('buildReverseIndex — playerSelf', () => {
  it('handles knowledge-keyed useCombinations', () => {
    const sk = baseSkeleton({
      playerSelf: {
        name: { de: 'P' },
        look: { text: { de: '...' } },
        useCombinations: {
          'knowledge:fact_secret': {
            events: [{ type: 'inventoryAdd', itemId: 'memory_item' }],
          },
        },
      },
    });
    const idx = buildReverseIndex(sk);
    const memSrcs = idx.itemSources.get('memory_item')!;
    expect(memSrcs).toHaveLength(1);
    expect(memSrcs[0]).toMatchObject({
      verb: 'USE',
      targetId: PLAYER_SELF_TARGET_ID,
      secondaryTargetId: 'knowledge:fact_secret',
      source: 'player.use',
      locationId: '__any__',
    });
  });

  it('indexes talkSeeds.revealsKnowledge as TALK source on self', () => {
    const sk = baseSkeleton({
      playerSelf: {
        name: { de: 'P' },
        look: { text: { de: '...' } },
        talkSeeds: [
          {
            id: 'self_1',
            response: { de: '...' },
            revealsKnowledge: { id: 'inner_strength', summary: { de: '...' }, gainedAt: '' },
          },
        ],
      },
    });
    const idx = buildReverseIndex(sk);
    const srcs = idx.factSources.get('inner_strength')!;
    expect(srcs).toHaveLength(1);
    expect(srcs[0]).toMatchObject({
      verb: 'TALK',
      targetId: PLAYER_SELF_TARGET_ID,
      source: 'player.talk',
      isSafe: true,
    });
  });
});

describe('buildReverseIndex — combat-win', () => {
  it('indexes opponent → defeated via COMBAT-WIN source', () => {
    const sk = baseSkeleton({
      beats: [beat(1, { type: 'HOOK' }), combatBeat(2, 'dragon')],
      npcs: [{ id: 'dragon', name: { de: 'Drache' }, role: { de: 'Gegner' }, dialogueHints: { de: '' }, initialStatus: 'hostile' }],
      locations: [
        {
          id: 'lair',
          name: { de: 'Höhle' },
          description: { de: '...' },
          npcIds: ['dragon'],
          connectionIds: [],
          interactables: [],
          biome: 'mountain',
        },
      ],
    });
    const idx = buildReverseIndex(sk);
    const srcs = idx.npcStatusSources.get('dragon:defeated')!;
    expect(srcs).toHaveLength(1);
    expect(srcs[0]).toMatchObject({
      verb: 'COMBAT-WIN',
      targetId: 'dragon',
      source: 'combat.win',
      locationId: 'lair',
    });
  });
});

describe('buildReverseIndex — determinism', () => {
  it('two builds produce structurally identical maps', () => {
    const make = () =>
      baseSkeleton({
        items: [
          { id: 'a', name: { de: 'a' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
          { id: 'b', name: { de: 'b' }, description: { de: '' }, purpose: 'critical', pickupable: true, initialLocation: 'loc_a' },
        ],
      });
    const a = buildReverseIndex(make());
    const b = buildReverseIndex(make());
    expect(Array.from(a.itemSources.keys()).sort()).toEqual(
      Array.from(b.itemSources.keys()).sort(),
    );
  });
});
