/**
 * Valve Pressure — Engine Types
 *
 * Class A math-optimization game. Reach a target pressure with limited
 * button clicks (3 ops: +A / -B / +C). Overshoot = overheat = fail.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type ValvePressurePhase = 'idle' | 'playing' | 'done';

export interface ValvePressureConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface ValvePressureDifficultyParams {
  /** Max clicks allowed. */
  maxClicks: number;
  /** Target pressure value. */
  target: number;
  /** Operation deltas. */
  ops: [number, number, number];
  /** Allowed overshoot before overheat. */
  overheatThreshold: number;
}

export interface ValvePressureState {
  phase: ValvePressurePhase;
  difficulty: DareDifficulty;
  pressure: number;
  clicksUsed: number;
  result: MiniGameResult | null;
}

export type ValvePressureAction =
  | { type: 'start'; config: ValvePressureConfig }
  | { type: 'press'; opIndex: 0 | 1 | 2 }
  | { type: 'submit' }
  | { type: 'cancel' }
  | { type: 'reset' };
