/**
 * turnEngine — critical paths.
 *
 * Covers:
 *   - LOOK cache hit (no LLM call after first LOOK)
 *   - Canned Interactable look text (no LLM)
 *   - Beat gate (requiredItems missing → GateBlocked, no LLM, no charge)
 *   - Item TAKE happy + invalid (item not in location)
 *
 * LLM-driven paths are exercised via injected llmCaller stubs.
 */
import { describe, it, expect, vi } from 'vitest';
import { processTurn, type LLMTurnCaller } from '@/lib/services/adventure/turnEngine';
import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  PlayerAction,
} from '@/shared/types/adventure.types';

// ============================================================================
// Test fixtures
// ============================================================================

const fixtureSkeleton = (): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'B1', en: 'B1' },
      summary: { de: 'Intro', en: 'Intro' },
      completionCriteria: '',
      completion: { kind: 'all-of', triggers: [] },
    },
    {
      id: 2,
      type: 'COMBAT',
      title: { de: 'Drache', en: 'Dragon' },
      summary: { de: '', en: '' },
      completionCriteria: '',
      completion: { kind: 'combat-won', opponentNpcId: 'npc_dragon' },
      opponentNpcId: 'npc_dragon',
      requiredSuccesses: 2,
      maxAttempts: 5,
      difficulty: 'hard',
      requiredItems: ['item_sword'],
      gateMessage: { de: 'Du brauchst das Schwert!', en: 'You need the sword!' },
    },
  ],
  npcs: [
    {
      id: 'npc_dragon',
      name: { de: 'Drache', en: 'Dragon' },
      role: { de: '', en: '' },
      dialogueHints: { de: '', en: '' },
      initialStatus: 'hostile',
    },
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
      name: { de: 'Start', en: 'Start' },
      description: { de: '', en: '' },
      npcIds: ['npc_lina'],
      connectionIds: ['loc_cave'],
      interactables: [
        {
          id: 'ix_tree',
          name: { de: 'Baum', en: 'Tree' },
          look: { text: { de: 'Ein alter Eichenbaum.', en: 'An old oak.' } },
          tier: 'flavor',
          defaultGateMessage: {
            de: 'Der Baum rauscht weiter.',
            en: 'The tree keeps rustling.',
          },
        },
      ],
      biome: 'plains',
    },
    {
      id: 'loc_cave',
      name: { de: 'Höhle', en: 'Cave' },
      description: { de: '', en: '' },
      npcIds: ['npc_dragon'],
      connectionIds: ['loc_start'],
      interactables: [],
      biome: 'mountain',
    },
  ],
  items: [
    {
      id: 'item_sword',
      name: { de: 'Schwert', en: 'Sword' },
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
  adventureGenre: 'heroic-quest',
  themes: [],
  playerSelf: {
    name: { de: 'Spieler', en: 'Player' },
    look: { text: { de: 'Du atmest tief durch.', en: 'You take a deep breath.' } },
  },
});

const fixtureState = (overrides: Partial<AdventureSessionState> = {}): AdventureSessionState => ({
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
  ...overrides,
});

// ============================================================================
// Tests
// ============================================================================

describe('turnEngine — canned LOOK fast-path', () => {
  it('LOOK on Interactable with canned text — no LLM call, caches result', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'LOOK', targetId: 'ix_tree' };

    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
    });

    expect(llmCaller).not.toHaveBeenCalled();
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('Eichenbaum');
    }
    expect(result.newState.lookCache['ix_tree']).toBeDefined();
  });

  it('second LOOK on cached entity — pulls from cache, no LLM', async () => {
    const llmCaller = vi.fn();
    const cachedState = fixtureState({
      lookCache: { ix_tree: { de: 'Cached desc', en: 'Cached desc' } },
    });
    const action: PlayerAction = { verb: 'LOOK', targetId: 'ix_tree' };

    const result = await processTurn(cachedState, fixtureSkeleton(), action, {
      llmCaller,
    });

    expect(llmCaller).not.toHaveBeenCalled();
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toBe('Cached desc');
    }
  });
});

describe('turnEngine — beat gate (combat with requiredItems)', () => {
  it('DARE on COMBAT-beat without required sword → GateBlocked, no LLM, no roll', async () => {
    const llmCaller = vi.fn();
    // Player is on beat 2 (combat) but doesn't have the sword
    const state = fixtureState({ currentBeatId: 2, currentLocationId: 'loc_cave' });
    const action: PlayerAction = { verb: 'DARE', targetId: 'npc_dragon' };

    const result = await processTurn(state, fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    expect(llmCaller).not.toHaveBeenCalled();
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('requiredItem');
    }
    // No combat-progress event emitted
    expect(result.events.find((e) => e.type === 'combatProgress')).toBeFalsy();
  });

  it('DARE on COMBAT-beat WITH required sword → combat proceeds (engine rolls + scores)', async () => {
    const llmCaller = vi.fn(async () => ({
      narration: 'Schlag!',
    }));

    const state = fixtureState({
      currentBeatId: 2,
      currentLocationId: 'loc_cave',
      inventory: ['item_sword'],
    });
    const action: PlayerAction = { verb: 'DARE', targetId: 'npc_dragon' };

    const result = await processTurn(state, fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(42),
    });

    // Combat must have emitted a roll + progress event
    const rollResult = result.events.find((e) => e.type === 'rollResult');
    const combatProgress = result.events.find((e) => e.type === 'combatProgress');
    expect(rollResult).toBeTruthy();
    expect(combatProgress).toBeTruthy();
    // LLM caller was invoked for combat narration
    expect(llmCaller).toHaveBeenCalledOnce();
  });
});

describe('turnEngine — TAKE item path (code-authoritative fast-path)', () => {
  it('TAKE existing item in location → adds to inventory, no LLM call', async () => {
    // TAKE is code-deterministic — the engine emits `inventoryAdd` itself
    // and bypasses the LLM entirely. This was previously LLM-driven and
    // failed silently when the LLM forgot to emit the event (caught by
    // the live walkthrough test).
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'TAKE', targetId: 'item_sword' };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
    });

    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.newState.inventory).toContain('item_sword');
    // Narration is code-emitted, not LLM
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('Schwert');
    }
    // Engine-emitted inventoryAdd event
    const add = result.events.find((e) => e.type === 'inventoryAdd');
    expect(add).toBeTruthy();
    if (add && add.type === 'inventoryAdd') {
      expect(add.itemId).toBe('item_sword');
    }
  });

  it('TAKE item from wrong location → wrongLocation gate, no LLM, inventory unchanged', async () => {
    const llmCaller = vi.fn();
    // Player is in loc_cave; sword is in loc_start
    const state = fixtureState({ currentLocationId: 'loc_cave' });
    const action: PlayerAction = { verb: 'TAKE', targetId: 'item_sword' };

    const result = await processTurn(state, fixtureSkeleton(), action, {
      llmCaller,
    });

    expect(llmCaller).not.toHaveBeenCalled();
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('wrongLocation');
    }
    expect(result.newState.inventory).toEqual([]);
  });

  it('TAKE non-pickupable item → notPickupable gate, no LLM, inventory unchanged', async () => {
    const llmCaller = vi.fn();
    // Build a fixture with a non-pickupable item at the start location.
    const skeleton = fixtureSkeleton();
    skeleton.items.push({
      id: 'item_rock',
      name: { de: 'Felsbrocken', en: 'Boulder' },
      description: { de: '', en: '' },
      purpose: 'optional',
      pickupable: false,
      initialLocation: 'loc_start',
    });
    const action: PlayerAction = { verb: 'TAKE', targetId: 'item_rock' };

    const result = await processTurn(fixtureState(), skeleton, action, { llmCaller });

    expect(llmCaller).not.toHaveBeenCalled();
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('notPickupable');
    }
    expect(result.newState.inventory).toEqual([]);
  });

  it('TAKE includes item description in narration when available', async () => {
    const skeleton = fixtureSkeleton();
    // Inject description on the sword
    skeleton.items[0].description = {
      de: 'Eine alte Klinge mit Runen.',
      en: 'An old rune-etched blade.',
    };
    const action: PlayerAction = { verb: 'TAKE', targetId: 'item_sword' };

    const result = await processTurn(fixtureState(), skeleton, action, {});

    expect(result.newState.inventory).toContain('item_sword');
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('Schwert');
      expect(narration.text).toContain('Eine alte Klinge mit Runen.');
    }
  });

  it('TAKE item from wrong location → wrongLocation gate names the item, not the raw id', async () => {
    const state = fixtureState({ currentLocationId: 'loc_cave' });
    const action: PlayerAction = { verb: 'TAKE', targetId: 'item_sword' };
    const result = await processTurn(state, fixtureSkeleton(), action, {});
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('wrongLocation');
      // German message addresses the entity by display name, not raw id
      expect(gate.message.de).toContain('Schwert');
      expect(gate.message.de).not.toContain('item_sword');
    }
  });

  it('USE item not in inventory → notInInventory gate addresses item by name', async () => {
    const action: PlayerAction = {
      verb: 'USE',
      targetId: 'item_sword',
      secondaryTargetId: 'npc_dragon',
    };
    // Player is at start with sword in start, but inventory is empty
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {});
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('notInInventory');
      expect(gate.message.de).toContain('Schwert');
      // Reformulated message avoids the German accusative-declension trap. The previous
      // form ("Du hast X nicht dabei") produced "Du hast Der Pfeifer nicht
      // dabei" — grammatically wrong for masculine items with nominative
      // article in their display name.
      expect(gate.message.de).toContain('nicht in deinem Inventar');
      expect(gate.message.de).not.toMatch(/^Du hast Der /); // regression-guard
    }
  });

  // Regression — items whose display name begins with a nominative article
  // ("Der Pfeifer", "Die Karte") used to render as "Du hast Der Pfeifer
  // nicht dabei." The reformulated message sidesteps declension entirely.
  it('notInInventory gate handles nominative-article item names without grammar bug', async () => {
    const skeleton = fixtureSkeleton();
    skeleton.items.push({
      id: 'item_pfeifer',
      name: { de: 'Der Pfeifer', en: 'The Whistler' },
      description: { de: '', en: '' },
      purpose: 'critical',
      pickupable: true,
      initialLocation: 'loc_cave', // not in current location
    });
    const action: PlayerAction = {
      verb: 'USE',
      targetId: 'item_pfeifer',
      secondaryTargetId: 'npc_dragon',
    };
    const result = await processTurn(fixtureState(), skeleton, action, {});
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      // wrongLocation path (item exists, but not in current location) — same
      // declension trap applied to "Der Pfeifer ist hier nicht zu sehen."
      // which is grammatically correct (nominative subject).
      expect(gate.message.de).toMatch(/^Der Pfeifer /);
      expect(gate.message.de).not.toContain('Du hast Der');
    }
  });

  it('TALK to NPC in different location → wrongLocation gate names the NPC', async () => {
    const state = fixtureState({ currentLocationId: 'loc_cave' });
    const action: PlayerAction = { verb: 'TALK', targetId: 'npc_lina' };
    const result = await processTurn(state, fixtureSkeleton(), action, {});
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('wrongLocation');
      expect(gate.message.de).toContain('Lina');
      expect(gate.message.de).not.toContain('npc_lina');
    }
  });

  it('LOOK at fully unknown id → unknownTarget gate, raw id echoed', async () => {
    const action: PlayerAction = {
      verb: 'LOOK',
      targetId: 'ghost_entity_never_existed',
    };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {});
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.reason).toBe('unknownTarget');
      expect(gate.message.de).toContain('ghost_entity_never_existed');
    }
  });

  it('TAKE on item already in inventory → friendly no-op narration, no second inventoryAdd, no gate', async () => {
    const llmCaller = vi.fn();
    const skeleton = fixtureSkeleton();
    skeleton.items[0].description = {
      de: 'Eine alte Klinge mit Runen.',
      en: 'An old rune-etched blade.',
    };
    const state = fixtureState({ inventory: ['item_sword'] });
    const action: PlayerAction = { verb: 'TAKE', targetId: 'item_sword' };

    const result = await processTurn(state, skeleton, action, { llmCaller });

    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.events.find((e) => e.type === 'gateBlocked')).toBeUndefined();
    expect(result.events.find((e) => e.type === 'inventoryAdd')).toBeUndefined();
    // Inventory unchanged — no duplicate entry
    expect(result.newState.inventory).toEqual(['item_sword']);
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('bereits dabei');
      expect(narration.text).toContain('Schwert');
      expect(narration.text).toContain('Eine alte Klinge mit Runen.');
    }
  });
});

// ============================================================================
// Strict beat-completion (code-authoritative trigger evaluation)
// ============================================================================

describe('turnEngine — strict beat completion (trigger authoritative)', () => {
  /**
   * Build a single-non-combat-beat skeleton where the trigger is
   * `has-item: [item_x]`. The TAKE path adds item_x; on next LLM turn the
   * trigger should fire regardless of what the LLM says.
   */
  const strictSkeleton = (): AdventureSkeleton => ({
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: 'B1', en: 'B1' },
        summary: { de: '', en: '' },
        completionCriteria: 'Spieler holt das Item',
        completion: { kind: 'has-item', itemIds: ['item_x'] },
      },
      {
        id: 2,
        type: 'RESOLUTION',
        title: { de: 'End', en: 'End' },
        summary: { de: '', en: '' },
        completionCriteria: 'done',
        completion: { kind: 'all-of', triggers: [] },
      },
    ],
    npcs: [
      {
        id: 'npc_a',
        name: { de: 'A', en: 'A' },
        role: { de: '', en: '' },
        dialogueHints: { de: '', en: '' },
        initialStatus: 'neutral',
      },
    ],
    locations: [
      {
        id: 'loc_a',
        name: { de: 'A', en: 'A' },
        description: { de: '', en: '' },
        npcIds: ['npc_a'],
        connectionIds: [],
        interactables: [],
        biome: 'plains',
      },
    ],
    items: [
      {
        id: 'item_x',
        name: { de: 'X', en: 'X' },
        description: { de: '', en: '' },
        purpose: 'critical',
        pickupable: true,
        initialLocation: 'loc_a',
      },
    ],
    startBeatId: 1,
    startLocationId: 'loc_a',
    winCondition: { de: 'won', en: 'won' },
    failCondition: { de: '', en: '' },
    adventureGenre: 'friendship',
    themes: [],
    playerSelf: {
      name: { de: '', en: '' },
      look: { text: { de: '', en: '' } },
    },
  });

  it('TALK to NPC: LLM cannot flip NPC status — npcStatuses unchanged, beat not completed', async () => {
    // Regression: previously the LLM could emit `npcStatusChange` events
    // which the engine applied without policy. That was the architectural
    // hole the play-turn schema-shrink closed. The LLMTurnResult interface
    // now exposes only `narration` — there's no way for the LLM to mutate
    // state at all. This test pins the contract.
    const skeletonWithStatusGate: AdventureSkeleton = {
      ...strictSkeleton(),
      beats: [
        {
          id: 1,
          type: 'HOOK',
          title: { de: 'Greet', en: 'Greet' },
          summary: { de: '', en: '' },
          completionCriteria: 'NPC must become friendly',
          completion: { kind: 'npc-status', npcId: 'npc_a', status: 'friendly' },
        },
        {
          id: 2,
          type: 'RESOLUTION',
          title: { de: 'End', en: 'End' },
          summary: { de: '', en: '' },
          completionCriteria: 'done',
          completion: { kind: 'has-item', itemIds: ['item_x'] },
        },
      ],
    };
    const llmCaller: LLMTurnCaller = vi.fn(async () => ({
      narration: 'You greet the NPC. They smile back warmly.',
    }));
    const state = fixtureState({
      currentBeatId: 1,
      currentLocationId: 'loc_a',
      npcStatuses: { npc_a: 'neutral' },
    });
    const result = await processTurn(
      state,
      skeletonWithStatusGate,
      { verb: 'TALK', targetId: 'npc_a' },
      { llmCaller },
    );
    // NPC status must be unchanged — LLM has no authority over state
    expect(result.newState.npcStatuses['npc_a']).toBe('neutral');
    // Beat must NOT have advanced
    expect(result.newState.currentBeatId).toBe(1);
    expect(result.events.some((e) => e.type === 'beatCompleted')).toBe(false);
    // Narration arrives intact
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
  });

  it('engine completes beat when trigger is satisfied — LLM not consulted', async () => {
    const llmCaller: LLMTurnCaller = vi.fn(async () => ({
      narration: '...',
    }));
    // Player ALREADY has item_x in inventory → trigger is satisfied
    const result = await processTurn(
      fixtureState({ currentBeatId: 1, inventory: ['item_x'] }),
      strictSkeleton(),
      { verb: 'LOOK', targetId: 'something' },
      { llmCaller },
    );
    expect(result.newState.currentBeatId).toBe(2); // advanced!
    expect(result.events.some((e) => e.type === 'beatCompleted')).toBe(true);
  });

  it('last-beat trigger fires → adventure ends as won', async () => {
    // Skeleton with single beat — completing it should end the adventure
    const single: AdventureSkeleton = {
      ...strictSkeleton(),
      beats: [
        {
          id: 1,
          type: 'RESOLUTION',
          title: { de: 'Only', en: 'Only' },
          summary: { de: '', en: '' },
          completionCriteria: 'done',
          completion: { kind: 'has-item', itemIds: ['item_x'] },
        },
      ],
    };
    const llmCaller: LLMTurnCaller = vi.fn(async () => ({
      narration: '...',
    }));
    const result = await processTurn(
      fixtureState({ currentBeatId: 1, inventory: ['item_x'] }),
      single,
      { verb: 'LOOK', targetId: 'x' },
      { llmCaller },
    );
    expect(result.events.some((e) => e.type === 'beatCompleted')).toBe(true);
    expect(result.events.some((e) => e.type === 'adventureEnded')).toBe(true);
    expect(result.ended).toBe('won');
  });
});

// ============================================================================
// Self-Action branch — LOOK/TALK/DARE/USE on PLAYER_SELF_TARGET_ID
// ============================================================================

describe('turnEngine — Self-Action branch (Phase E)', () => {
  // Skeleton with a populated playerSelf block — content covers all four
  // verbs so individual tests can pick the path they're exercising.
  const selfSkeleton = (): AdventureSkeleton => {
    const base = fixtureSkeleton();
    return {
      ...base,
      playerSelf: {
        name: { de: 'Konrad', en: 'Conrad' },
        archetype: {
          de: 'Ein scheuer Junge auf der Suche nach Mut.',
          en: 'A shy boy searching for courage.',
        },
        look: {
          text: {
            de: 'Du atmest tief durch, deine Hände zittern leicht.',
            en: 'You breathe deep, your hands tremble slightly.',
          },
        },
        talkSeeds: [
          {
            id: 'seed_mom_advice',
            response: {
              de: 'Du erinnerst dich an Mamas Worte: "Sei mutig."',
              en: 'You recall mom\'s words: "Be brave."',
            },
            revealsKnowledge: {
              id: 'fact_moms_advice',
              summary: { de: 'Mamas Rat', en: "Mom's advice" },
              gainedAt: new Date(0).toISOString(),
            },
          },
        ],
        dares: [
          {
            id: 'dare_face_fear',
            kind: 'dice',
            difficulty: 'easy',
            onSuccess: {
              narration: { de: 'Du fasst Mut!', en: 'You find courage!' },
              events: [
                {
                  type: 'knowledgeGained',
                  factId: 'fact_courage',
                  summary: { de: 'Mut gefunden', en: 'Courage found' },
                },
              ],
            },
            onPartial: { events: [] },
            onFail: { events: [] },
            recoveryOnFail: { activatesInteractableIds: [] },
          },
        ],
        useCombinations: {
          item_sword: {
            narration: {
              de: 'Du klammerst dich an das Schwert — ein vertrauter Halt.',
              en: 'You grip the sword — a familiar anchor.',
            },
            events: [
              {
                type: 'knowledgeGained',
                factId: 'fact_resolve',
                summary: { de: 'Entschlossenheit', en: 'Resolve' },
              },
            ],
          },
          'knowledge:fact_moms_advice': {
            narration: {
              de: 'Mit Mamas Stimme im Kopf wirst du ruhiger.',
              en: "With mom's voice in mind, you calm down.",
            },
            events: [],
          },
        },
      },
    };
  };

  it('LOOK on self — returns canned look.text, no LLM', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'LOOK', targetId: '__player_self__' };
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).not.toHaveBeenCalled();
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('atmest tief');
    }
  });

  it('TALK on self — first matching seed fires + knowledge gained', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'TALK', targetId: '__player_self__' };
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.newState.knowledgeGained.some((k) => k.id === 'fact_moms_advice')).toBe(
      true,
    );
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('Mama');
    }
  });

  it('DARE on self — rolls dice + applies success branch + knowledge gained', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'DARE', targetId: '__player_self__' };
    // seededRng(1) on 'easy' yields a success raw=6 (deterministic by seed).
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.events.find((e) => e.type === 'rollResult')).toBeTruthy();
    expect(result.newState.knowledgeGained.some((k) => k.id === 'fact_courage')).toBe(
      true,
    );
  });

  it('USE item_sword on self — outcome applied', async () => {
    const llmCaller = vi.fn();
    const state = fixtureState({ inventory: ['item_sword'] });
    const action: PlayerAction = {
      verb: 'USE',
      targetId: '__player_self__',
      secondaryTargetId: 'item_sword',
    };
    const result = await processTurn(state, selfSkeleton(), action, { llmCaller });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.newState.knowledgeGained.some((k) => k.id === 'fact_resolve')).toBe(
      true,
    );
  });

  it('USE knowledge-key on self — outcome applied', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = {
      verb: 'USE',
      targetId: '__player_self__',
      secondaryTargetId: 'knowledge:fact_moms_advice',
    };
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).not.toHaveBeenCalled();
    const narration = result.events.find((e) => e.type === 'narration');
    expect(narration).toBeTruthy();
    if (narration && narration.type === 'narration') {
      expect(narration.text).toContain('Mama');
    }
  });

  it('USE on self with unknown secondaryTarget — gate blocked, no LLM', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = {
      verb: 'USE',
      targetId: '__player_self__',
      secondaryTargetId: 'item_unknown',
    };
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.events.find((e) => e.type === 'gateBlocked')).toBeTruthy();
  });

  it('TAKE on self — gate blocked, no LLM, no inventory change', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'TAKE', targetId: '__player_self__' };
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.events.find((e) => e.type === 'gateBlocked')).toBeTruthy();
    expect(result.newState.inventory).toEqual([]);
  });

  it('GIVE on self — gate blocked', async () => {
    const llmCaller = vi.fn();
    const action: PlayerAction = { verb: 'GIVE', targetId: '__player_self__' };
    const result = await processTurn(fixtureState(), selfSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.events.find((e) => e.type === 'gateBlocked')).toBeTruthy();
  });


  it('Phase F.4 — auto-discovers an interactable when LLM marks it inline', async () => {
    const llmCaller = vi.fn(async () => ({
      narration: 'Du siehst einen [[ix_tree|alten Baum]].',
    }));
    const action: PlayerAction = { verb: 'LOOK' }; // no target → generic LLM path
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
    });
    expect(llmCaller).toHaveBeenCalled();
    expect(result.newState.discoveredInteractables?.['loc_start']).toContain('ix_tree');
  });

  it('Phase F.4 — auto-discovers an interactable when player TAKEs it (via dare-path)', async () => {
    const llmCaller = vi.fn();
    const skeleton = fixtureSkeleton();
    // Give ix_tree a canned dare that adds an item — TAKE on item, not on ix
    // here actually, but DARE goes through canned-DARE path which also discovers
    skeleton.locations[0].interactables[0] = {
      id: 'ix_tree',
      name: { de: 'Baum', en: 'Tree' },
      look: { text: { de: 'Baum.', en: 'Tree.' } },
      dare: {
        kind: 'dice',
        difficulty: 'easy',
        onSuccess: { events: [] },
        onPartial: { events: [] },
        onFail: { events: [] },
        recoveryOnFail: { activatesInteractableIds: [] },
      },
      tier: 'easter-egg',
      defaultGateMessage: { de: '.', en: '.' },
    };
    const action: PlayerAction = { verb: 'DARE', targetId: 'ix_tree' };
    const result = await processTurn(fixtureState(), skeleton, action, {
      llmCaller,
      rng: seededRng(1),
    });
    expect(llmCaller).not.toHaveBeenCalled();
    expect(result.newState.discoveredInteractables?.['loc_start']).toContain('ix_tree');
  });

  it('Phase F.3 — verb mismatch on interactable uses defaultGateMessage, no LLM', async () => {
    const llmCaller = vi.fn();
    const skeleton = fixtureSkeleton();
    skeleton.locations[0].interactables.push({
      id: 'ix_wind',
      name: { de: 'Wind', en: 'Wind' },
      look: { text: { de: 'Der Wind weht.', en: 'The wind blows.' } },
      tier: 'flavor',
      defaultGateMessage: {
        de: 'Der Wind rauscht weiter, ohne dich zu beachten.',
        en: 'The wind keeps rustling, ignoring you.',
      },
    });
    const action: PlayerAction = { verb: 'DARE', targetId: 'ix_wind' };
    const result = await processTurn(fixtureState(), skeleton, action, { llmCaller });
    expect(llmCaller).not.toHaveBeenCalled();
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.message.de).toContain('Wind');
    }
  });

  it('Phase F.3 — gateOverrides take precedence over defaultGateMessage', async () => {
    const llmCaller = vi.fn();
    const skeleton = fixtureSkeleton();
    skeleton.locations[0].interactables.push({
      id: 'ix_painting',
      name: { de: 'Gemälde', en: 'Painting' },
      look: { text: { de: 'Ein altes Gemälde.', en: 'An old painting.' } },
      tier: 'flavor',
      defaultGateMessage: {
        de: 'Das Gemälde reagiert nicht.',
        en: "The painting doesn't react.",
      },
      gateOverrides: {
        TAKE: {
          de: 'Das Gemälde ist viel zu schwer.',
          en: 'The painting is far too heavy.',
        },
      },
    });
    const action: PlayerAction = { verb: 'TAKE', targetId: 'ix_painting' };
    const result = await processTurn(fixtureState(), skeleton, action, { llmCaller });
    expect(llmCaller).not.toHaveBeenCalled();
    const gate = result.events.find((e) => e.type === 'gateBlocked');
    expect(gate).toBeTruthy();
    if (gate && gate.type === 'gateBlocked') {
      expect(gate.message.de).toContain('schwer');
    }
  });

  it('triggerCondition with currentBeatId — non-match falls through to generic fallback', async () => {
    const llmCaller = vi.fn();
    const skeleton = selfSkeleton();
    skeleton.playerSelf!.dares = [
      {
        id: 'dare_only_beat_2',
        kind: 'dice',
        triggerCondition: { currentBeatId: 2 },
        difficulty: 'easy',
        onSuccess: { events: [] },
        onPartial: { events: [] },
        onFail: { events: [] },
        recoveryOnFail: { activatesInteractableIds: [] },
      },
    ];
    const action: PlayerAction = { verb: 'DARE', targetId: '__player_self__' };
    // Player is on beat 1 — dare condition (beat 2) doesn't match → fallback narration
    const result = await processTurn(fixtureState(), skeleton, action, {
      llmCaller,
      rng: seededRng(1),
    });
    expect(llmCaller).not.toHaveBeenCalled();
    // No rollResult event because we never picked a dare
    expect(result.events.find((e) => e.type === 'rollResult')).toBeFalsy();
    // Should be a plain narration (the fallback "you steady yourself..." text)
    expect(result.events.find((e) => e.type === 'narration')).toBeTruthy();
  });
});

// ============================================================================
// computeNewlyUnlockedLocations + computeEffectiveNewBeatId — pill-derivation
// from beat-gate diff. Pills should appear ONLY in the turn that crosses a
// location's requiredBeatId, AND only if that location is adjacent to the
// player's new position.
// ============================================================================

import {
  computeNewlyUnlockedLocations,
  computeEffectiveNewBeatId,
} from '@/lib/services/adventure/turnEngine';

describe('computeNewlyUnlockedLocations', () => {
  const sk = (
    locations: Array<{ id: string; requiredBeatId?: number; connectionIds: string[] }>,
  ): AdventureSkeleton => ({
    schemaVersion: 1,
    beats: [],
    npcs: [],
    items: [],
    locations: locations.map((l) => ({
      id: l.id,
      name: { de: l.id, en: l.id },
      description: { de: '', en: '' },
      npcIds: [],
      connectionIds: l.connectionIds,
      interactables: [],
      biome: 'plains',
      ...(l.requiredBeatId !== undefined ? { requiredBeatId: l.requiredBeatId } : {}),
    })),
    startLocationId: locations[0]?.id ?? 'start',
    startBeatId: 1,
    winCondition: { de: '', en: '' },
    failCondition: { de: '', en: '' },
    adventureGenre: 'friendship',
    themes: [],
    playerSelf: {
      name: { de: '', en: '' },
      look: { text: { de: '', en: '' } },
    },
  });

  it('returns [] when beat did not advance', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B'] },
      { id: 'B', requiredBeatId: 2, connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 1, 'A')).toEqual([]);
  });

  it('returns [] when no adjacent location has a requiredBeatId', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B'] },
      { id: 'B', connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 5, 'A')).toEqual([]);
  });

  it('returns the adjacent location whose requiredBeatId matches the new beat', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B'] },
      { id: 'B', requiredBeatId: 2, connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 2, 'A')).toEqual(['B']);
  });

  it('handles multi-beat jumps: locations with requiredBeatId in (initial, new] all qualify', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B', 'C', 'D'] },
      { id: 'B', requiredBeatId: 2, connectionIds: ['A'] },
      { id: 'C', requiredBeatId: 3, connectionIds: ['A'] },
      { id: 'D', requiredBeatId: 5, connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 4, 'A').sort()).toEqual(['B', 'C']);
  });

  it('excludes non-adjacent locations even if their requiredBeatId matches', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B'] },
      { id: 'B', connectionIds: ['A'] },
      { id: 'C', requiredBeatId: 2, connectionIds: [] }, // not adjacent to A
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 2, 'A')).toEqual([]);
  });

  it('excludes self-reference even if currentLocationId itself has requiredBeatId', () => {
    const skeleton = sk([
      { id: 'A', requiredBeatId: 2, connectionIds: ['B'] },
      { id: 'B', connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 2, 'A')).toEqual([]);
  });

  it('treats requiredBeatId === initialBeatId as "already-was-reachable" (strict >)', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B'] },
      { id: 'B', requiredBeatId: 1, connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 2, 'A')).toEqual([]);
  });

  it('treats requiredBeatId === newBeatId as just-unlocked (<=)', () => {
    const skeleton = sk([
      { id: 'A', connectionIds: ['B'] },
      { id: 'B', requiredBeatId: 3, connectionIds: ['A'] },
    ]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 3, 'A')).toEqual(['B']);
  });

  it('returns [] when currentLocationId is not in the skeleton (defensive)', () => {
    const skeleton = sk([{ id: 'A', connectionIds: [] }]);
    expect(computeNewlyUnlockedLocations(skeleton, 1, 5, 'GHOST')).toEqual([]);
  });
});

describe('computeEffectiveNewBeatId', () => {
  const skeleton: AdventureSkeleton = {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: '', en: '' },
        summary: { de: '', en: '' },
        completionCriteria: '',
        completion: { kind: 'has-item', itemIds: [] },
      },
      {
        id: 2,
        type: 'DISCOVERY',
        title: { de: '', en: '' },
        summary: { de: '', en: '' },
        completionCriteria: '',
        completion: { kind: 'has-item', itemIds: [] },
      },
      {
        id: 3,
        type: 'CLIMAX',
        title: { de: '', en: '' },
        summary: { de: '', en: '' },
        completionCriteria: '',
        completion: { kind: 'has-item', itemIds: [] },
      },
    ],
    npcs: [],
    items: [],
    locations: [],
    startLocationId: 'start',
    startBeatId: 1,
    winCondition: { de: '', en: '' },
    failCondition: { de: '', en: '' },
    adventureGenre: 'friendship',
    themes: [],
    playerSelf: {
      name: { de: '', en: '' },
      look: { text: { de: '', en: '' } },
    },
  };

  it('returns postApply beatId unchanged when no beatCompleted events present', () => {
    expect(computeEffectiveNewBeatId(2, [{ type: 'narration', text: '...' }], skeleton)).toBe(2);
  });

  it('uses explicit nextBeatId from a beatCompleted event when higher than postApply', () => {
    expect(
      computeEffectiveNewBeatId(
        1,
        [{ type: 'beatCompleted', beatId: 1, nextBeatId: 3 }],
        skeleton,
      ),
    ).toBe(3);
  });

  it('infers nextBeatId via nextBeatAfter when explicit override missing', () => {
    expect(
      computeEffectiveNewBeatId(
        1,
        [{ type: 'beatCompleted', beatId: 1 }],
        skeleton,
      ),
    ).toBe(2);
  });

  it('keeps postApply beatId if it is already greater than any inferred candidate', () => {
    expect(
      computeEffectiveNewBeatId(
        5,
        [{ type: 'beatCompleted', beatId: 1 }],
        skeleton,
      ),
    ).toBe(5);
  });
});
