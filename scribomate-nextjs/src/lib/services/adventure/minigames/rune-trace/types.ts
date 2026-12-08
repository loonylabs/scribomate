/**
 * Rune Trace — Engine Types
 *
 * Class A touch-path game. Player drags finger across waypoints in order;
 * must not lift before completing the sequence.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type RuneTracePhase = 'idle' | 'tracing' | 'done';

export interface Waypoint {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

export interface RuneTraceConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface RuneTraceDifficultyParams {
  waypointCount: number;
  /** Hit radius in normalized units. */
  hitRadius: number;
  /** Minimum distance between any two waypoints (normalized units). */
  minDistance: number;
  /** Hard time limit once the trace begins (ms). */
  timeLimitMs: number;
}

export interface RuneTraceState {
  phase: RuneTracePhase;
  difficulty: DareDifficulty;
  waypoints: Waypoint[];
  /** 0-based index of next waypoint to hit. */
  nextIndex: number;
  /** True if player lifted finger mid-trace. */
  lifted: boolean;
  /** Time limit copied into state at start, for UI consumption. */
  timeLimitMs: number;
  result: MiniGameResult | null;
}

export type RuneTraceAction =
  | { type: 'start'; config: RuneTraceConfig }
  | { type: 'beginTrace' }
  | { type: 'enterWaypoint'; index: number }
  | { type: 'lift' }
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
