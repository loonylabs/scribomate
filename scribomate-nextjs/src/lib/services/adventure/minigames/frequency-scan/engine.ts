/**
 * Frequency Scan — Engine
 *
 * Pure reducer. UI provides position updates (setPosition) + periodic
 * ticks (tick) to accumulate lockProgress. When the player holds inside
 * the zone for `lockDurationMs`, the active target is "locked" and the
 * engine advances to the next pre-generated target. Once all targets are
 * locked, the game ends with success.
 *
 * Outcomes:
 *   - all targets locked                   → success
 *   - timeout / cancel, ≥1 target locked   → partial
 *   - timeout / cancel, 0 locked but close → partial (closestApproach ≤ 2× zone)
 *   - timeout / cancel, never close        → fail
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  FrequencyScanAction,
  FrequencyScanDifficultyParams,
  FrequencyScanState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, FrequencyScanDifficultyParams> = {
  easy:   { timeLimitMs: 60_000, zoneHalfWidth: 0.10, lockDurationMs: 3000, targetsTotal: 4 },
  medium: { timeLimitMs: 60_000, zoneHalfWidth: 0.07, lockDurationMs: 3000, targetsTotal: 6 },
  hard:   { timeLimitMs: 60_000, zoneHalfWidth: 0.05, lockDurationMs: 3000, targetsTotal: 8 },
};

export function getDifficultyParams(difficulty: DareDifficulty): FrequencyScanDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): FrequencyScanState {
  return {
    phase: 'idle',
    targets: [],
    currentTargetIndex: 0,
    targetPosition: 0.5,
    zoneHalfWidth: 0.1,
    currentPosition: 0.5,
    lockDurationMs: 1500,
    lockProgressMs: 0,
    closestApproach: 1,
    result: null,
  };
}

/**
 * Generate `count` distinct target positions in [0.1, 0.9] with at least
 * 2× zone-width minimum spacing between any two. If the constraint can't
 * be satisfied within the attempt budget (very narrow track), the leftover
 * slots accept unconstrained random positions.
 */
function generateTargets(rng: () => number, count: number, zoneHalfWidth: number): number[] {
  const minDistance = zoneHalfWidth * 2;
  const targets: number[] = [];
  let attempts = 0;
  while (targets.length < count && attempts < 200) {
    const candidate = 0.1 + rng() * 0.8;
    if (targets.every((t) => Math.abs(t - candidate) >= minDistance)) {
      targets.push(candidate);
    }
    attempts++;
  }
  while (targets.length < count) targets.push(0.1 + rng() * 0.8);
  return targets;
}

function makeResult(
  outcome: 'success' | 'partial' | 'fail',
  closestApproach: number,
  lockProgressMs: number,
  targetsHit: number,
  targetsTotal: number,
): MiniGameResult {
  return {
    outcome,
    metadata: {
      timeUsedMs: lockProgressMs,
      correctInputs: targetsHit,
      totalInputs: targetsTotal,
      // closestApproach reported via streakAchieved as a scaled-int telemetry surrogate
      streakAchieved: Math.round((1 - closestApproach) * 100),
    },
  };
}

export function reduce(state: FrequencyScanState, action: FrequencyScanAction): FrequencyScanState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const targets = generateTargets(rng, params.targetsTotal, params.zoneHalfWidth);
      return {
        phase: 'scanning',
        targets,
        currentTargetIndex: 0,
        targetPosition: targets[0]!,
        zoneHalfWidth: params.zoneHalfWidth,
        currentPosition: 0.5,
        lockDurationMs: params.lockDurationMs,
        lockProgressMs: 0,
        closestApproach: 1,
        result: null,
      };
    }

    case 'setPosition': {
      if (state.phase !== 'scanning') return state;
      const clamped = Math.min(1, Math.max(0, action.position));
      const distance = Math.abs(state.targetPosition - clamped);
      const closestApproach = Math.min(state.closestApproach, distance);
      return {
        ...state,
        currentPosition: clamped,
        closestApproach,
      };
    }

    case 'tick': {
      if (state.phase !== 'scanning') return state;
      const distance = Math.abs(state.targetPosition - state.currentPosition);
      const inZone = distance <= state.zoneHalfWidth;
      const nextLock = inZone ? state.lockProgressMs + action.deltaMs : 0;

      // Current target locked → advance, or finish if last
      if (nextLock >= state.lockDurationMs) {
        const nextIndex = state.currentTargetIndex + 1;
        const targetsHit = nextIndex;
        // All targets locked → success
        if (nextIndex >= state.targets.length) {
          return {
            ...state,
            phase: 'done',
            currentTargetIndex: nextIndex,
            lockProgressMs: state.lockDurationMs,
            result: makeResult('success', state.closestApproach, state.lockDurationMs, targetsHit, state.targets.length),
          };
        }
        // Advance to next target; reset lock + closest tracking for the new one
        return {
          ...state,
          currentTargetIndex: nextIndex,
          targetPosition: state.targets[nextIndex]!,
          lockProgressMs: 0,
          closestApproach: 1,
        };
      }

      return { ...state, lockProgressMs: nextLock };
    }

    case 'timeout':
    case 'cancel': {
      if (state.phase === 'done') return state;
      const targetsHit = state.currentTargetIndex;
      const targetsTotal = state.targets.length || 1;
      let outcome: 'partial' | 'fail';
      if (targetsHit >= 1) {
        outcome = 'partial';
      } else if (state.closestApproach <= state.zoneHalfWidth * 2) {
        outcome = 'partial';
      } else {
        outcome = 'fail';
      }
      return {
        ...state,
        phase: 'done',
        result: makeResult(outcome, state.closestApproach, state.lockProgressMs, targetsHit, targetsTotal),
      };
    }

    case 'reset':
      return createInitialState();

    default: {
      const _exhaustive: never = action;
      void _exhaustive;
      return state;
    }
  }
}
