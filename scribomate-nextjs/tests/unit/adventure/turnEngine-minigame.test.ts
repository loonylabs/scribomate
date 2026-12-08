/**
 * turnEngine — minigame DARE branches: pre-game-turn + retry-marker.
 *
 * Two server paths exercised here:
 *   - Interactable.dare (`kind: 'minigame'`) at the top of processTurn
 *   - playerSelf.dares[*] (`kind: 'minigame'`) inside processSelfAction
 *
 * Each branch has two outcomes:
 *   (a) `action.minigameResult === undefined` → emit pre-game-turn carrying
 *       the narrativeHook (stripped of entity markers) + a
 *       `[[minigame:<type>:<id>|🎲 …]]` inline-marker. No state mutations.
 *   (b) `action.minigameResult ∈ {success, partial, fail}` → branch into
 *       onSuccess/onPartial/onFail. On `fail`, the narration carries an
 *       appended `[[minigame:<type>:<id>|🔄 …]]` retry-marker.
 */
import { describe, it, expect, vi } from 'vitest';
import { processTurn, type LLMTurnCaller } from '@/lib/services/adventure/turnEngine';
import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  PlayerAction,
} from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';

const baseOutcome = (text: string) => ({
  narration: { de: text, en: '' },
  events: [],
});

const fixtureSkeleton = (): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'B1', en: '' },
      summary: { de: '', en: '' },
      completionCriteria: '',
      completion: { kind: 'all-of', triggers: [] },
    },
  ],
  npcs: [],
  locations: [
    {
      id: 'loc_start',
      name: { de: 'Stube', en: '' },
      description: { de: '', en: '' },
      biome: 'forest',
      npcIds: [],
      connectionIds: [],
      interactables: [
        {
          id: 'ix_truhe',
          name: { de: 'Alte Truhe', en: '' },
          look: { text: { de: 'Eine alte Truhe.', en: '' } },
          tier: 'chain',
          defaultGateMessage: { de: '', en: '' },
          dare: {
            kind: 'minigame',
            minigame: {
              kind: 'lockbox-dial',
              difficulty: 'medium',
              narrativeHook: { de: 'Das Schloss klickt verheißungsvoll.', en: '' },
            },
            onSuccess: baseOutcome('Du knackst das Schloss.'),
            onPartial: baseOutcome('Du knackst es halb.'),
            onFail: baseOutcome('Das Schloss bleibt verschlossen.'),
          },
        },
        {
          id: 'ix_hook_with_marker',
          name: { de: 'Amulett-Truhe', en: '' },
          look: { text: { de: '', en: '' } },
          tier: 'chain',
          defaultGateMessage: { de: '', en: '' },
          dare: {
            kind: 'minigame',
            minigame: {
              kind: 'simon-says',
              difficulty: 'easy',
              narrativeHook: {
                de: 'Du untersuchst das [[item_amulett|alte Amulett]] genau.',
                en: '',
              },
            },
            onSuccess: baseOutcome('Erfolg.'),
            onPartial: baseOutcome('Naja.'),
            onFail: baseOutcome('Versagt.'),
          },
        },
        {
          id: 'ix_no_hook',
          name: { de: 'Nameloses Ding', en: '' },
          look: { text: { de: '', en: '' } },
          tier: 'chain',
          defaultGateMessage: { de: '', en: '' },
          dare: {
            kind: 'minigame',
            minigame: { kind: 'button-mash', difficulty: 'easy' },
            onSuccess: baseOutcome('OK'),
            onPartial: baseOutcome('OK'),
            onFail: baseOutcome('Fehlschlag.'),
          },
        },
      ],
    },
  ],
  items: [
    {
      id: 'item_amulett',
      name: { de: 'Amulett', en: '' },
      description: { de: '', en: '' },
      purpose: 'optional',
      pickupable: true,
      initialLocation: 'loc_start',
    },
  ],
  startBeatId: 1,
  startLocationId: 'loc_start',
  winCondition: { de: 'Won', en: '' },
  failCondition: { de: 'Lost', en: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: 'Marit', en: '' },
    look: { text: { de: '', en: '' } },
    dares: [
      {
        id: 'dare_innerer_sprung',
        kind: 'minigame',
        minigame: {
          kind: 'simon-says',
          difficulty: 'easy',
          narrativeHook: { de: 'Du sammelst all deinen Mut.', en: '' },
        },
        onSuccess: baseOutcome('Du springst!'),
        onPartial: baseOutcome('Wackelig.'),
        onFail: baseOutcome('Der Mut verlässt dich.'),
      },
    ],
  },
});

const fixtureState = (
  overrides: Partial<AdventureSessionState> = {},
): AdventureSessionState => ({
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

const llmFail = vi.fn(async (): Promise<never> => {
  throw new Error('LLM must not be called for minigame branches');
});
const llmCaller = llmFail as unknown as LLMTurnCaller;

function findNarration(events: { type: string }[]): string {
  const n = events.find((e) => e.type === 'narration') as
    | { type: 'narration'; text: string }
    | undefined;
  return n?.text ?? '';
}

describe('turnEngine — Interactable.dare minigame: pre-game-turn', () => {
  it('DARE on interactable-minigame without outcome → emits hook + start-marker, no state mutation', async () => {
    const action: PlayerAction = { verb: 'DARE', targetId: 'ix_truhe' };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    expect(llmFail).not.toHaveBeenCalled();
    const text = findNarration(result.events);
    expect(text).toContain('Das Schloss klickt verheißungsvoll.');
    expect(text).toContain('[[minigame:ix:ix_truhe|🎲 Spiel starten]]');
    // No minigame-resolved event yet — the player hasn't played.
    expect(result.events.find((e) => e.type === 'minigameResolved')).toBeFalsy();
  });

  it('strips entity-markers from the hook before injecting it into the narration', async () => {
    const action: PlayerAction = { verb: 'DARE', targetId: 'ix_hook_with_marker' };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    // Entity marker should be stripped to plain text (no `[[item_amulett|…]]`).
    expect(text).not.toContain('[[item_amulett');
    expect(text).toContain('alte Amulett');
    // Minigame marker is the only clickable thing in the pre-game turn.
    expect(text).toContain('[[minigame:ix:ix_hook_with_marker|🎲');
  });

  it('falls back to a generic hook when the minigame has no narrativeHook', async () => {
    const action: PlayerAction = { verb: 'DARE', targetId: 'ix_no_hook' };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toContain('Eine Herausforderung tut sich auf');
    expect(text).toContain('[[minigame:ix:ix_no_hook|🎲');
  });
});

describe('turnEngine — Interactable.dare minigame: resolve branches', () => {
  it('outcome=success → onSuccess narration, no marker injected', async () => {
    const action: PlayerAction = {
      verb: 'DARE',
      targetId: 'ix_truhe',
      minigameResult: 'success',
    };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toBe('Du knackst das Schloss.');
    expect(text).not.toContain('[[minigame');
    expect(result.events.find((e) => e.type === 'minigameResolved')).toBeTruthy();
  });

  it('outcome=partial → onPartial narration, no marker injected', async () => {
    const action: PlayerAction = {
      verb: 'DARE',
      targetId: 'ix_truhe',
      minigameResult: 'partial',
    };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toBe('Du knackst es halb.');
    expect(text).not.toContain('[[minigame');
  });

  it('outcome=fail → onFail narration with appended retry-marker', async () => {
    const action: PlayerAction = {
      verb: 'DARE',
      targetId: 'ix_truhe',
      minigameResult: 'fail',
    };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toContain('Das Schloss bleibt verschlossen.');
    expect(text).toContain('[[minigame:ix:ix_truhe|🔄 Nochmal versuchen]]');
  });
});

describe('turnEngine — playerSelf.dares minigame', () => {
  it('DARE on self without target + no outcome → pre-game-turn with self-marker', async () => {
    const action: PlayerAction = { verb: 'DARE' };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toContain('Du sammelst all deinen Mut.');
    expect(text).toContain('[[minigame:self:dare_innerer_sprung|🎲 Spiel starten]]');
  });

  it('DARE on self with outcome=fail → onFail narration + self-retry-marker', async () => {
    const action: PlayerAction = {
      verb: 'DARE',
      targetId: PLAYER_SELF_TARGET_ID,
      minigameResult: 'fail',
    };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toContain('Der Mut verlässt dich.');
    expect(text).toContain('[[minigame:self:dare_innerer_sprung|🔄 Nochmal versuchen]]');
  });

  it('DARE on self with outcome=success → onSuccess narration, no marker', async () => {
    const action: PlayerAction = {
      verb: 'DARE',
      targetId: PLAYER_SELF_TARGET_ID,
      minigameResult: 'success',
    };
    const result = await processTurn(fixtureState(), fixtureSkeleton(), action, {
      llmCaller,
      rng: seededRng(1),
    });

    const text = findNarration(result.events);
    expect(text).toBe('Du springst!');
    expect(text).not.toContain('[[minigame');
  });
});
