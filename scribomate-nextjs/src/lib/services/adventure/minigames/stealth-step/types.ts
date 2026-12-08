/**
 * Stealth Step — Engine Types
 *
 * Class A anti-mash rhythm game. Tap to step; gap between taps must stay
 * in a target BPM band. Too fast = loud noise. Too slow = caught.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type StealthStepPhase = 'idle' | 'walking' | 'done';

export interface StealthStepConfig {
  difficulty: DareDifficulty;
}

export interface StealthStepDifficultyParams {
  /** Total steps needed. */
  stepCount: number;
  /** Target gap min/max in ms. */
  minGapMs: number;
  maxGapMs: number;
}

export interface StealthStepState {
  phase: StealthStepPhase;
  difficulty: DareDifficulty;
  /** Per-step status. */
  results: Array<'good' | 'too-fast' | 'too-slow' | 'pending'>;
  /** Steps taken so far (good + bad). */
  stepsTaken: number;
  /** Good steps so far. */
  goodCount: number;
  /** Timestamp of last tap (performance.now()). 0 means first step pending. */
  lastTapAt: number;
  result: MiniGameResult | null;
}

export type StealthStepAction =
  | { type: 'start'; config: StealthStepConfig }
  | { type: 'tap'; at: number }
  | { type: 'cancel' }
  | { type: 'reset' };
