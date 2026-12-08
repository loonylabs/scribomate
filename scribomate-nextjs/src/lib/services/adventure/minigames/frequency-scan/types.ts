/**
 * Frequency Scan — Engine Types
 *
 * Reflex game. Player slides a marker across a track hunting an invisible
 * sweet-spot. Holding inside the zone for `lockDurationMs` "locks" a spot.
 * The player must lock N targets in sequence (4/6/8 by difficulty); a new
 * random spot is picked after each lock. Time-limit per difficulty applies
 * to the whole sequence.
 *
 * Visualization is a Geiger-counter-style needle whose deflection grows
 * with proximity to the (hidden) target. The needle has a small ambient
 * jitter for a "live instrument" feel.
 *
 * Engine itself tracks: current player position, lock-progress on the
 * active target, closest-approach for partial-outcome scoring on cancel
 * or timeout, and the list of pre-generated targets + current target index.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type FrequencyScanPhase = 'idle' | 'scanning' | 'done';

export interface FrequencyScanConfig {
  difficulty: DareDifficulty;
  /** Optional seed for deterministic target placement. */
  seed?: number;
}

export interface FrequencyScanDifficultyParams {
  /** Total time limit in ms before the game auto-fails. */
  timeLimitMs: number;
  /** Half-width of the sweet-spot zone (0..1 of track). */
  zoneHalfWidth: number;
  /** How long the player must hold in the zone to lock (ms). */
  lockDurationMs: number;
  /** Number of distinct spots that must be locked in sequence. */
  targetsTotal: number;
}

export interface FrequencyScanState {
  phase: FrequencyScanPhase;
  /** All target positions for this run, pre-generated at 'start'. */
  targets: number[];
  /** Index of the target the player is currently hunting (0..targets.length). */
  currentTargetIndex: number;
  /** Convenience snapshot of targets[currentTargetIndex]. */
  targetPosition: number;
  /** Half-width of the sweet-spot zone, embedded at start. */
  zoneHalfWidth: number;
  /** Player's current slider position (0..1). */
  currentPosition: number;
  /** Required hold duration to lock the current target (ms). */
  lockDurationMs: number;
  /** Accumulated time inside the current target's zone (ms). Resets on exit or lock-complete. */
  lockProgressMs: number;
  /** Smallest |target - position| observed for the CURRENT target. Resets when advancing. */
  closestApproach: number;
  result: MiniGameResult | null;
}

export type FrequencyScanAction =
  | { type: 'start'; config: FrequencyScanConfig }
  | { type: 'setPosition'; position: number }
  /** UI tick — adds deltaMs to lockProgress if currently in zone, resets if not. */
  | { type: 'tick'; deltaMs: number }
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
