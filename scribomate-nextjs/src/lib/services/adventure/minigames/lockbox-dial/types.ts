/**
 * Lockbox Dial — Engine Types
 *
 * Class A radial precision game. A 0..rangeMax-1 dial with a fixed target
 * zone. Player rotates the dial (click-and-drag) and releases. Release
 * inside the tolerance zone → stage cleared, advance to the next target.
 * Each stage has its own hard time limit (5/4/3s easy/medium/hard); on
 * timeout the stage counts as failed and the engine advances.
 *
 * Sequence is always 3 stages (classic combination-lock). Difficulty
 * scales tolerance window and per-stage time pressure.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type LockboxDialPhase = 'idle' | 'dialing' | 'done';

export interface LockboxDialConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface LockboxDialDifficultyParams {
  /** Range max (exclusive). Dial covers 0..rangeMax-1. */
  rangeMax: number;
  /** Acceptance window ±tolerance from target (dial units, with circular wrap). */
  tolerance: number;
  /** Hard time limit per stage in ms. Timeout = stage failed. */
  timeLimitMsPerStage: number;
  /** Number of target positions to clear in sequence. */
  stagesTotal: number;
}

export interface LockboxDialState {
  phase: LockboxDialPhase;
  /** Difficulty embedded at start so reducer can re-lookup params. */
  difficulty: DareDifficulty;
  /** Target positions in sequence (0..rangeMax-1). */
  targets: number[];
  /** 0-based index of the current target. */
  currentTargetIndex: number;
  /** Number of stages cleared so far. */
  stagesCompleted: number;
  /** Mirror of params.timeLimitMsPerStage for the UI countdown. */
  timeLimitMsPerStage: number;
  result: MiniGameResult | null;
}

export type LockboxDialAction =
  | { type: 'start'; config: LockboxDialConfig }
  /** Player released the dial at `value`. In-zone → advance, otherwise no-op (keep dialing). */
  | { type: 'releaseAt'; value: number }
  /** Per-stage timer ran out → stage failed, advance. */
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
