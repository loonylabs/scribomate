/**
 * getMinigameConfigByContextId — looks up the MiniGameConfig for a marker
 * context (`ix:<id>` or `self:<id>`) against the skeleton. Used by the
 * client when the player clicks a `[[minigame:<type>:<id>|…]]` inline-
 * marker in the adventure narration.
 */
import { describe, it, expect } from 'vitest';
import {
  getMinigameConfigByContextId,
  isValidMinigameContext,
} from '@/lib/services/adventure/minigames/getMinigameConfigByContextId';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';
import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

const lockboxMinigame: MiniGameConfig = {
  kind: 'lockbox-dial',
  difficulty: 'medium',
};

const simonMinigame: MiniGameConfig = {
  kind: 'simon-says',
  difficulty: 'easy',
};

const baseOutcome = {
  narration: { de: '', en: '' },
  events: [],
};

const skeleton: AdventureSkeleton = {
  schemaVersion: 1,
  beats: [],
  npcs: [],
  locations: [
    {
      id: 'forsthaus_stube',
      name: { de: 'Stube', en: 'Living Room' },
      description: { de: '', en: '' },
      biome: 'forest',
      npcIds: [],
      connectionIds: [],
      interactables: [
        {
          id: 'alte_truhe',
          name: { de: 'Alte Truhe', en: 'Old Chest' },
          look: { text: { de: '', en: '' } },
          tier: 'chain',
          defaultGateMessage: { de: '', en: '' },
          dare: {
            kind: 'minigame',
            minigame: lockboxMinigame,
            onSuccess: baseOutcome,
            onPartial: baseOutcome,
            onFail: baseOutcome,
          },
        },
        {
          id: 'plain_stone',
          name: { de: 'Stein', en: 'Stone' },
          look: { text: { de: '', en: '' } },
          tier: 'flavor',
          defaultGateMessage: { de: '', en: '' },
        },
        {
          id: 'dice_lever',
          name: { de: 'Hebel', en: 'Lever' },
          look: { text: { de: '', en: '' } },
          tier: 'chain',
          defaultGateMessage: { de: '', en: '' },
          dare: {
            kind: 'dice',
            difficulty: 'medium',
            onSuccess: baseOutcome,
            onPartial: baseOutcome,
            onFail: baseOutcome,
            recoveryOnFail: {
              activatesInteractableIds: ['plain_stone'],
            },
          },
        },
      ],
    },
  ],
  items: [],
  startBeatId: 1,
  startLocationId: 'forsthaus_stube',
  winCondition: { de: '', en: '' },
  failCondition: { de: '', en: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: 'Marit', en: 'Marit' },
    look: { text: { de: '', en: '' } },
    dares: [
      {
        id: 'dare_inner_leap',
        kind: 'minigame',
        minigame: simonMinigame,
        onSuccess: baseOutcome,
        onPartial: baseOutcome,
        onFail: baseOutcome,
      },
      {
        id: 'dare_dice_only',
        kind: 'dice',
        difficulty: 'easy',
        onSuccess: baseOutcome,
        onPartial: baseOutcome,
        onFail: baseOutcome,
        recoveryOnFail: { activatesInteractableIds: [] },
      },
    ],
  },
};

describe('getMinigameConfigByContextId', () => {
  describe('ix context', () => {
    it('resolves a valid interactable minigame', () => {
      const result = getMinigameConfigByContextId(skeleton, 'ix', 'alte_truhe');
      expect(result).not.toBeNull();
      expect(result?.source).toBe('interactable');
      expect(result?.minigame).toEqual(lockboxMinigame);
      expect(result?.resolvedTargetId).toBe('alte_truhe');
    });

    it('returns null when the interactable does not exist', () => {
      expect(getMinigameConfigByContextId(skeleton, 'ix', 'ghost_id')).toBeNull();
    });

    it('returns null when the interactable has no dare', () => {
      expect(getMinigameConfigByContextId(skeleton, 'ix', 'plain_stone')).toBeNull();
    });

    it('returns null when the interactable dare is dice (not minigame)', () => {
      expect(getMinigameConfigByContextId(skeleton, 'ix', 'dice_lever')).toBeNull();
    });
  });

  describe('self context', () => {
    it('resolves a valid playerSelf minigame dare by id', () => {
      const result = getMinigameConfigByContextId(skeleton, 'self', 'dare_inner_leap');
      expect(result).not.toBeNull();
      expect(result?.source).toBe('playerSelf');
      expect(result?.minigame).toEqual(simonMinigame);
      expect(result?.resolvedTargetId).toBe(PLAYER_SELF_TARGET_ID);
    });

    it('returns null when the dare id is unknown', () => {
      expect(getMinigameConfigByContextId(skeleton, 'self', 'no_such_dare')).toBeNull();
    });

    it('returns null when the dare is dice-only (not minigame)', () => {
      expect(getMinigameConfigByContextId(skeleton, 'self', 'dare_dice_only')).toBeNull();
    });

    it('returns null when playerSelf has no dares array', () => {
      const noDares = { ...skeleton, playerSelf: { ...skeleton.playerSelf, dares: undefined } };
      expect(getMinigameConfigByContextId(noDares, 'self', 'dare_inner_leap')).toBeNull();
    });
  });
});

describe('isValidMinigameContext', () => {
  it('returns true for a resolvable ix context', () => {
    expect(isValidMinigameContext(skeleton, 'ix', 'alte_truhe')).toBe(true);
  });

  it('returns true for a resolvable self context', () => {
    expect(isValidMinigameContext(skeleton, 'self', 'dare_inner_leap')).toBe(true);
  });

  it('returns false for an unresolvable context', () => {
    expect(isValidMinigameContext(skeleton, 'ix', 'ghost')).toBe(false);
    expect(isValidMinigameContext(skeleton, 'self', 'nope')).toBe(false);
  });
});
