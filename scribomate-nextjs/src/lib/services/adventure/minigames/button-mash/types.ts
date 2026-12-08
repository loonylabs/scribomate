/**
 * Button Mash — Engine Types
 *
 * Hold-and-Release power-meter game. Player holds a button, power meter
 * fills, release in the sweet-spot zone = hit. Multiple rounds per
 * difficulty (easy=1, medium=2, hard=3).
 *
 * Engine tracks rounds + per-round success. UI handles power-meter
 * animation and computes is-in-zone at release time.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type ButtonMashPhase = 'idle' | 'round' | 'done';

export interface ButtonMashConfig {
  difficulty: DareDifficulty;
}

export interface ButtonMashDifficultyParams {
  rounds: number;
  /** Half-width of the sweet-spot zone in the power-meter (0..1). */
  zoneHalfWidth: number;
  /** Time to fully fill the power meter at hold (ms). */
  fillDurationMs: number;
}

export interface ButtonMashState {
  phase: ButtonMashPhase;
  totalRounds: number;
  /** 0-based current round index. */
  currentRound: number;
  /** Per-round results — true = hit, false = miss. */
  successesInRound: boolean[];
  result: MiniGameResult | null;
}

export type ButtonMashAction =
  | { type: 'start'; config: ButtonMashConfig }
  | { type: 'releaseAttempt'; isInZone: boolean }
  | { type: 'cancel' }
  | { type: 'reset' };
