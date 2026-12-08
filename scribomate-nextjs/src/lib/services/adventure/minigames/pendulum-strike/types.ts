/**
 * Pendulum Strike — Engine Types
 *
 * Reflex-based mini-game: tap when the pendulum is inside the sweet-spot zone.
 * Auto-ends on target-streak (success); cancel emits partial/fail by maxStreak.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type PendulumPhase = 'idle' | 'swinging' | 'done';

export interface PendulumStrikeConfig {
  difficulty: DareDifficulty;
}

export interface PendulumDifficultyParams {
  /** Streak the player must hit consecutively to win. */
  targetStreak: number;
  /** Sweet-spot half-width as fraction of pendulum range (0..1).
   *  Smaller = harder. */
  zoneHalfWidth: number;
  /** Full-swing period in ms (one left→right→left cycle). */
  periodMs: number;
}

export interface PendulumState {
  phase: PendulumPhase;
  /** Current consecutive-hit count; resets to 0 on miss. */
  currentStreak: number;
  /** Maximum streak achieved during this session. */
  maxStreak: number;
  /** Total taps registered (hit + miss). */
  attempts: number;
  /** Embedded at start() — lets cancel resolve outcome without re-passing the config. */
  targetStreak: number;
  /** Final result; null until phase === 'done'. */
  result: MiniGameResult | null;
}

export type PendulumAction =
  | { type: 'start'; config: PendulumStrikeConfig }
  | { type: 'attemptHit'; isInZone: boolean }
  | { type: 'cancel' }
  | { type: 'reset' };
