/**
 * Stuck-Reset Integration — verifies that turnEngine.finalize() consults the
 * walkthrough engine after each turn and resets stuckTurns when plan-progress
 * was made (item added, knowledge gained, npc-status pivoted toward plan
 * target, plan-relevant location entered, combat-success delta).
 *
 * Drives processTurn end-to-end with stub LLM caller / canned outcomes.
 */
import { describe, it, expect, vi } from 'vitest';
import { processTurn } from '@/lib/services/adventure/turnEngine';
import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  PlayerAction,
} from '@/shared/types/adventure.types';

const baseSkeleton = (): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'B1' },
      summary: { de: '...' },
      completionCriteria: '',
      completion: { kind: 'has-item', itemIds: ['key'] },
    },
    {
      id: 2,
      type: 'RESOLUTION',
      title: { de: 'B2' },
      summary: { de: '...' },
      completionCriteria: '',
      completion: { kind: 'all-of', triggers: [] },
    },
  ],
  npcs: [],
  locations: [
    {
      id: 'loc_a',
      name: { de: 'A' },
      description: { de: '...' },
      npcIds: [],
      connectionIds: [],
      interactables: [
        {
          id: 'ix_tree',
          name: { de: 'Baum' },
          look: { text: { de: 'Ein Baum.' } },
          tier: 'flavor',
          defaultGateMessage: { de: '...' },
        },
      ],
      biome: 'plains',
    },
  ],
  items: [
    {
      id: 'key',
      name: { de: 'Schlüssel' },
      description: { de: '' },
      purpose: 'critical',
      pickupable: true,
      initialLocation: 'loc_a',
    },
  ],
  startBeatId: 1,
  startLocationId: 'loc_a',
  winCondition: { de: '' },
  failCondition: { de: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: { name: { de: 'P' }, look: { text: { de: '...' } } },
});

const baseState = (overrides: Partial<AdventureSessionState> = {}): AdventureSessionState => ({
  schemaVersion: 1,
  currentBeatId: 1,
  currentLocationId: 'loc_a',
  visitedLocations: ['loc_a'],
  inventory: [],
  knowledgeGained: [],
  npcStatuses: {},
  beatProgress: {},
  stuckTurns: 5, // simulate accumulated stuck state
  lookCache: {},
  discoveredInteractables: {},
  turnLog: [],
  ttsEnabled: false,
  sfxEnabled: true,
  currentMood: 'peaceful',
  ...overrides,
});

describe('finalize() stuck-reset — plan-progress detection', () => {
  it('TAKE of plan-required item resets stuckTurns to 0', async () => {
    const action: PlayerAction = { verb: 'TAKE', targetId: 'key' };
    const result = await processTurn(baseState(), baseSkeleton(), action, {
      llmCaller: vi.fn(),
      rng: seededRng(1),
    });
    // TAKE goes through the canned fast-path (no LLM, no stuckTurns increment)
    // and finalize() runs planMovedForward → since inventoryAdd fired and the
    // plan changed (item now in inv → beat-complete now triggerable), reset.
    expect(result.newState.stuckTurns).toBe(0);
    // also confirm beat-completion fired
    expect(result.events.some((e) => e.type === 'beatCompleted')).toBe(true);
  });

  it('LOOK at a flavor interactable does NOT reset stuckTurns', async () => {
    const action: PlayerAction = { verb: 'LOOK', targetId: 'ix_tree' };
    const startState = baseState({ stuckTurns: 5 });
    const result = await processTurn(startState, baseSkeleton(), action, {
      llmCaller: vi.fn(),
      rng: seededRng(1),
    });
    // LOOK has no state-delta events that match the plan, so no reset.
    expect(result.newState.stuckTurns).toBe(5);
  });

  it('TAKE of an off-plan item does NOT reset stuckTurns', async () => {
    // Add an optional, off-plan item the player can also pick up.
    const sk = baseSkeleton();
    sk.items.push({
      id: 'flower',
      name: { de: 'Blume' },
      description: { de: '' },
      purpose: 'optional',
      pickupable: true,
      initialLocation: 'loc_a',
    });
    // Completion already shifted to a different target — flower is unrelated.
    const action: PlayerAction = { verb: 'TAKE', targetId: 'flower' };
    const startState = baseState({ stuckTurns: 5 });
    const result = await processTurn(startState, sk, action, {
      llmCaller: vi.fn(),
      rng: seededRng(1),
    });
    // Plan never targeted 'flower' → planAfter still equals planBefore →
    // planMovedForward returns false → stuckTurns unchanged.
    expect(result.newState.stuckTurns).toBe(5);
  });
});
