/**
 * Beat Progression
 *
 * Logic for advancing through Adventure beats:
 *   - `checkGate(state, beat)` — has the player met `requiredItems` /
 *     `requiredKnowledge`? Used BEFORE any LLM call to short-circuit
 *     gated COMBAT/CLIMAX beats with `gateMessage`.
 *   - `advanceBeat(state, skeleton)` — flip to the next beat, reset
 *     stuck counter, init beatProgress.
 *   - `combatOutcome(progress, roll)` — apply roll result to combat
 *     counter; returns 'continue' | 'won' | 'lost'.
 *
 * All functions are pure: take state, return new state or decision.
 */

import type {
  AdventureSessionState,
  AdventureBeat,
  AdventureSkeleton,
  AdventureEndedEvent,
  BeatCompletedEvent,
  BeatCompletionTrigger,
  CombatBeat,
  BeatProgress,
} from '@/shared/types/adventure.types';
import type { RollLevel } from './diceRoller';
import { evaluateTrigger } from './triggerEvaluator';

// ============================================================================
// Gate checks — run BEFORE LLM call
// ============================================================================

export type GateCheckResult =
  | { gated: false }
  | {
      gated: true;
      reason: 'requiredItem' | 'requiredKnowledge';
      missing: string[];
      message?: Record<string, string>;
    };

/**
 * Check whether the player is allowed to attempt this beat right now.
 * Returns gated:true with reason + missing IDs if not.
 *
 * Only `COMBAT` and explicitly-gated beats run this check at the
 * orchestration layer; LOOK/TALK/TAKE/GIVE never gate.
 */
export function checkGate(
  state: AdventureSessionState,
  beat: AdventureBeat,
): GateCheckResult {
  if (beat.requiredItems && beat.requiredItems.length > 0) {
    const missingItems = beat.requiredItems.filter(
      (id) => !state.inventory.includes(id),
    );
    if (missingItems.length > 0) {
      return {
        gated: true,
        reason: 'requiredItem',
        missing: missingItems,
        message: beat.gateMessage,
      };
    }
  }

  if (beat.requiredKnowledge && beat.requiredKnowledge.length > 0) {
    const known = new Set(state.knowledgeGained.map((k) => k.id));
    const missingKnow = beat.requiredKnowledge.filter((id) => !known.has(id));
    if (missingKnow.length > 0) {
      return {
        gated: true,
        reason: 'requiredKnowledge',
        missing: missingKnow,
        message: beat.gateMessage,
      };
    }
  }

  return { gated: false };
}

// ============================================================================
// Beat advancement
// ============================================================================

/**
 * Advance to the next beat in id-order. Returns null if already at the
 * RESOLUTION beat (i.e. no further beat exists).
 */
export function nextBeatAfter(
  currentBeatId: number,
  skeleton: AdventureSkeleton,
): AdventureBeat | null {
  const sorted = [...skeleton.beats].sort((a, b) => a.id - b.id);
  const idx = sorted.findIndex((b) => b.id === currentBeatId);
  if (idx < 0 || idx >= sorted.length - 1) return null;
  return sorted[idx + 1];
}

/**
 * Apply a beat-completion transition. Resets stuckTurns, optionally
 * moves the player to the next beat's startLocationId, and initialises
 * beatProgress for the new beat.
 */
export function applyBeatCompletion(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  nextBeatIdOverride?: number,
): AdventureSessionState {
  const nextBeat = nextBeatIdOverride
    ? skeleton.beats.find((b) => b.id === nextBeatIdOverride) ?? null
    : nextBeatAfter(state.currentBeatId, skeleton);

  if (!nextBeat) {
    // No further beat — caller should mark adventure as won
    return state;
  }

  const newProgress: BeatProgress = {
    successes: 0,
    attempts: 0,
    startedAt: new Date().toISOString(),
  };

  return {
    ...state,
    currentBeatId: nextBeat.id,
    currentLocationId: nextBeat.startLocationId ?? state.currentLocationId,
    stuckTurns: 0,
    beatProgress: { ...state.beatProgress, [nextBeat.id]: newProgress },
    // Clear recovery markers — they were specific to the just-completed beat.
    // (Recovery is a "stuck in current beat" UX; once we advance, the
    // schlamassel is resolved by definition.)
    activeRecoveryInteractableIds: [],
    activeRecoveryAugmentedCompletion: undefined,
  };
}

/** True if this is the last beat (no nextBeatAfter). */
export function isLastBeat(
  beatId: number,
  skeleton: AdventureSkeleton,
): boolean {
  return nextBeatAfter(beatId, skeleton) === null;
}

// ============================================================================
// Combat resolution
// ============================================================================

export type CombatProgression = 'continue' | 'won' | 'lost';

/**
 * Apply a DARE roll to a COMBAT beat's progress counter.
 *
 * - `success`: successes++, attempts++. won when successes ≥ requiredSuccesses.
 * - `partial`: attempts++ only (stalemate — narrative breathing room).
 * - `fail`: attempts++ only. lost when attempts ≥ maxAttempts and
 *           still below requiredSuccesses.
 */
export function applyCombatRoll(
  beat: CombatBeat,
  progress: BeatProgress,
  rollLevel: RollLevel,
): { progress: BeatProgress; outcome: CombatProgression } {
  let { successes, attempts } = progress;

  if (rollLevel === 'success') {
    successes++;
    attempts++;
  } else {
    attempts++;
  }

  const newProgress: BeatProgress = {
    ...progress,
    successes,
    attempts,
  };

  if (successes >= beat.requiredSuccesses) {
    return { progress: newProgress, outcome: 'won' };
  }
  if (attempts >= beat.maxAttempts) {
    return { progress: newProgress, outcome: 'lost' };
  }
  return { progress: newProgress, outcome: 'continue' };
}

/** Type-guard for COMBAT beat. */
export function isCombatBeat(beat: AdventureBeat): beat is CombatBeat {
  return beat.type === 'COMBAT';
}

// ============================================================================
// Beat-advance after state mutation
// ============================================================================

export interface MaybeAdvanceBeatResult {
  /** Possibly-advanced session state. Same reference as input when `advanced=false`. */
  state: AdventureSessionState;
  /** Did the helper actually advance the beat? */
  advanced: boolean;
  /** Emitted when `advanced=true` — caller is responsible for appending to events[]. */
  completionEvent?: BeatCompletedEvent;
  /** Set when advancing the LAST beat — caller persists session.status='won'. */
  endedEvent?: AdventureEndedEvent;
}

/**
 * Single source of truth for beat-advance-after-state-mutation. Any code path
 * that mutates session state (turn engine `finalize`, /move endpoint, future
 * debug-tools, …) MUST call this AFTER the mutation to keep `currentBeatId`
 * in sync with the beat's `completion` trigger.
 *
 * Mirrors the logic that previously lived inline in `turnEngine.finalize`:
 *   1. Skip combat beats — they advance via explicit attempts in turnEngine.
 *   2. Evaluate base trigger + activeRecoveryAugmentedCompletion AND-ed.
 *   3. On match: call `applyBeatCompletion`, emit `beatCompleted`. If no
 *      further beat exists, also emit `adventureEnded:won` with the
 *      skeleton's `winCondition` narration.
 *
 * The caller is responsible for:
 *   - appending `completionEvent` / `endedEvent` to the turn's `events[]`
 *   - persisting `session.status = 'won'` when `endedEvent` fires
 */
export function maybeAdvanceBeat(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): MaybeAdvanceBeatResult {
  const currentBeat = skeleton.beats.find((b) => b.id === state.currentBeatId);
  if (!currentBeat) return { state, advanced: false };
  if (isCombatBeat(currentBeat)) return { state, advanced: false };

  const baseSatisfied = evaluateTrigger(currentBeat.completion, state, skeleton);
  const augmented: BeatCompletionTrigger | undefined =
    state.activeRecoveryAugmentedCompletion;
  const augmentedSatisfied = augmented
    ? evaluateTrigger(augmented, state, skeleton)
    : true;

  if (!(baseSatisfied && augmentedSatisfied)) {
    return { state, advanced: false };
  }

  const completionEvent: BeatCompletedEvent = {
    type: 'beatCompleted',
    beatId: currentBeat.id,
  };
  const advancedState = applyBeatCompletion(
    { ...state, stuckTurns: 0 },
    skeleton,
  );
  const next = nextBeatAfter(currentBeat.id, skeleton);
  if (!next) {
    const endedEvent: AdventureEndedEvent = {
      type: 'adventureEnded',
      outcome: 'won',
      finalNarration: skeleton.winCondition,
    };
    return {
      state: advancedState,
      advanced: true,
      completionEvent,
      endedEvent,
    };
  }
  return {
    state: advancedState,
    advanced: true,
    completionEvent,
  };
}
