/**
 * Resolve a mini-game `MiniGameConfig` from a marker context-id of the
 * shape `<type>:<id>` where type ∈ {ix, self}. Used by the adventure
 * narration flow: when the player clicks a `[[minigame:<type>:<id>|…]]`
 * inline-marker, the shell looks up the config locally (no server
 * roundtrip) and opens the overlay.
 *
 * Replaces the legacy verb+target-driven `findMiniGameDare` helper.
 * The combat-beat source is intentionally NOT supported — `turnEngine`
 * Section 6 ignores `combatMinigame` today (combat is dice-only on the
 * server), so opening a modal for it would dead-end on resolve. If/when
 * the server gains combat-minigame execution, this helper should grow
 * a `beat` type.
 */

import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';
import type {
  AdventureSkeleton,
  Interactable,
  MiniGameConfig,
} from '@/shared/types/adventure.types';
import type { MinigameMarkerContextType } from '@/lib/services/adventure/inlineMentions';

export interface MinigameContextLookup {
  /** The config to feed into MiniGameOverlay. */
  minigame: MiniGameConfig;
  /** Origin tag for telemetry/debugging. */
  source: 'interactable' | 'playerSelf';
  /**
   * The action.targetId to send back to the server when the player
   * resolves the mini-game (outcome travels as `minigameResult`).
   * For `ix`: the interactable id (== contextId). For `self`: the
   * `PLAYER_SELF_TARGET_ID` sentinel.
   */
  resolvedTargetId: string;
}

function findInteractable(
  skeleton: AdventureSkeleton,
  targetId: string,
): Interactable | null {
  for (const loc of skeleton.locations) {
    const ix = loc.interactables.find((i) => i.id === targetId);
    if (ix) return ix;
  }
  return null;
}

export function getMinigameConfigByContextId(
  skeleton: AdventureSkeleton,
  contextType: MinigameMarkerContextType,
  contextId: string,
): MinigameContextLookup | null {
  if (contextType === 'ix') {
    const ix = findInteractable(skeleton, contextId);
    if (!ix?.dare || ix.dare.kind !== 'minigame') return null;
    return {
      minigame: ix.dare.minigame,
      source: 'interactable',
      resolvedTargetId: contextId,
    };
  }

  if (contextType === 'self') {
    const dares = skeleton.playerSelf?.dares ?? [];
    const dare = dares.find((d) => d.id === contextId);
    if (!dare || dare.kind !== 'minigame') return null;
    return {
      minigame: dare.minigame,
      source: 'playerSelf',
      resolvedTargetId: PLAYER_SELF_TARGET_ID,
    };
  }

  return null;
}

/**
 * Lightweight existence check used by the inline-mention sanitiser
 * (Phase 6). Returns true iff the marker's context resolves to an
 * actual minigame DARE in the skeleton. Trigger-conditions are NOT
 * evaluated — the marker stays clickable, the click-handler decides
 * whether to actually open the modal.
 */
export function isValidMinigameContext(
  skeleton: AdventureSkeleton,
  contextType: MinigameMarkerContextType,
  contextId: string,
): boolean {
  return getMinigameConfigByContextId(skeleton, contextType, contextId) !== null;
}
