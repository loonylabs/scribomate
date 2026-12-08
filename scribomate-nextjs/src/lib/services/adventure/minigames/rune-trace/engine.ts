/**
 * Rune Trace — Engine
 *
 * Pure reducer. UI dispatches `enterWaypoint` when the finger drag enters
 * a waypoint's hit radius. Engine checks if it's the next expected one.
 * `lift` ends the trace; if not all waypoints hit, it's a fail/partial.
 *
 * Outcome:
 *   - All waypoints hit in order, no lifts → success
 *   - ≥half waypoints hit before lift/cancel → partial
 *   - else → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  RuneTraceAction,
  RuneTraceConfig,
  RuneTraceDifficultyParams,
  RuneTraceState,
  Waypoint,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, RuneTraceDifficultyParams> = {
  easy:   { waypointCount: 10, hitRadius: 0.08, minDistance: 0.20, timeLimitMs: 30_000 },
  medium: { waypointCount: 12, hitRadius: 0.07, minDistance: 0.17, timeLimitMs: 30_000 },
  hard:   { waypointCount: 15, hitRadius: 0.06, minDistance: 0.15, timeLimitMs: 30_000 },
};

export function getDifficultyParams(difficulty: DareDifficulty): RuneTraceDifficultyParams {
  return PARAMS[difficulty];
}

/**
 * Generate waypoints with a minimum spacing constraint so the player's
 * hit zones never overlap. Up to 400 attempts per slot; if the constraint
 * proves infeasible the last slots accept the closest fallback found.
 */
export function generateWaypoints(count: number, rng: Rng, minDistance = 0): Waypoint[] {
  const points: Waypoint[] = [];
  for (let i = 0; i < count; i++) {
    let best: Waypoint | null = null;
    let bestMinDist = -1;
    for (let attempt = 0; attempt < 400; attempt++) {
      const candidate: Waypoint = {
        x: 0.10 + rng() * 0.80,
        y: 0.10 + rng() * 0.80,
      };
      // Compute the minimum distance from candidate to any existing point.
      let minDistToExisting = Infinity;
      for (const p of points) {
        const d = Math.hypot(candidate.x - p.x, candidate.y - p.y);
        if (d < minDistToExisting) minDistToExisting = d;
      }
      if (points.length === 0 || minDistToExisting >= minDistance) {
        best = candidate;
        break;
      }
      // Keep the candidate with the LARGEST min-dist as a fallback if no
      // perfect placement is found in the attempt budget.
      if (minDistToExisting > bestMinDist) {
        bestMinDist = minDistToExisting;
        best = candidate;
      }
    }
    points.push(best ?? { x: 0.5, y: 0.5 });
  }
  return points;
}

export function createInitialState(): RuneTraceState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    waypoints: [],
    nextIndex: 0,
    lifted: false,
    timeLimitMs: 0,
    result: null,
  };
}

function resolveOutcome(state: RuneTraceState): MiniGameResult {
  const hit = state.nextIndex;
  const total = state.waypoints.length;
  const metadata = { correctInputs: hit, totalInputs: total };
  if (hit === total && !state.lifted && total > 0) {
    return { outcome: 'success', metadata };
  }
  if (hit >= Math.ceil(total / 2)) {
    return { outcome: 'partial', metadata };
  }
  return { outcome: 'fail', metadata };
}

export function reduce(state: RuneTraceState, action: RuneTraceAction): RuneTraceState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const waypoints = generateWaypoints(params.waypointCount, rng, params.minDistance);
      return {
        phase: 'idle',
        difficulty: action.config.difficulty,
        waypoints,
        nextIndex: 0,
        lifted: false,
        timeLimitMs: params.timeLimitMs,
        result: null,
      };
    }

    case 'beginTrace': {
      if (state.phase !== 'idle') return state;
      return { ...state, phase: 'tracing', nextIndex: 0, lifted: false };
    }

    case 'enterWaypoint': {
      if (state.phase !== 'tracing') return state;
      // Only the next-expected waypoint counts. Anything else is a drive-through
      // (waypoints are randomly placed — the finger naturally glides over
      // unrelated ones on the way) → ignore silently. Game-over is only on lift.
      if (action.index !== state.nextIndex) return state;
      const nextIndex = state.nextIndex + 1;
      if (nextIndex >= state.waypoints.length) {
        const final = { ...state, nextIndex, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final) };
      }
      return { ...state, nextIndex };
    }

    case 'lift':
    case 'timeout': {
      if (state.phase !== 'tracing') return state;
      const final = { ...state, lifted: true, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final) };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final) };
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
