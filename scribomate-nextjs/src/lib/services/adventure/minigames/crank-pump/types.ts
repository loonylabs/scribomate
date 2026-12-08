/**
 * Crank Pump — Engine Types
 *
 * Class A sustained-rhythm game. Energy bar decays constantly; gentle
 * regular taps keep it in the target band. Multi-stage: each stage has
 * its own band-position; once held for `holdMsPerStage` the band shifts
 * to the next pre-generated position and the player must re-adjust.
 * Stage counts: easy 2 / medium 4 / hard 6.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type CrankPumpPhase = 'idle' | 'pumping' | 'done';

export interface CrankPumpConfig {
  difficulty: DareDifficulty;
  /** Optional seed for deterministic band generation. */
  seed?: number;
}

export interface CrankPumpBand {
  bandMin: number;
  bandMax: number;
}

export interface CrankPumpDifficultyParams {
  /** Number of band-stages to clear for success. */
  stagesTotal: number;
  /** Hold duration in band required per stage (ms). */
  holdMsPerStage: number;
  /** Height of each band on the 0..1 energy axis. */
  bandWidth: number;
  /** Energy added per tap (0..1). */
  tapBoost: number;
  /** Decay per second (0..1). */
  decayPerSec: number;
  /** Bar level at which overheat triggers (immediate fail). */
  overheatLevel: number;
}

export interface CrankPumpState {
  phase: CrankPumpPhase;
  difficulty: DareDifficulty;
  /** Energy level [0..1]. */
  energy: number;
  /** Pre-generated band positions for this run. */
  stages: CrankPumpBand[];
  /** Index of the currently active stage (0..stages.length). */
  currentStageIndex: number;
  /** Number of stages completed so far (== currentStageIndex when not in 'done'). */
  stagesCompleted: number;
  /** Accumulated ms spent in the CURRENT stage's band — resets when advancing. */
  inBandMs: number;
  /** Last update timestamp (performance.now()). */
  lastTickAt: number;
  /** True if overheated (immediate fail). */
  overheated: boolean;
  result: MiniGameResult | null;
}

export type CrankPumpAction =
  | { type: 'start'; config: CrankPumpConfig; nowMs: number }
  | { type: 'tap'; nowMs: number }
  | { type: 'tick'; nowMs: number }
  | { type: 'cancel' }
  | { type: 'reset' };
