/**
 * Imperius Resist — Engine Types
 *
 * Class A "Anti-Simon": signals light up one after another. Normal pulses
 * must be tapped; trap pulses (visually distinct) must NOT be tapped.
 * Difficulty controls signal count, trap count, and reaction window.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type ImperiusResistPhase = 'idle' | 'showing' | 'awaiting' | 'done';

export interface ImperiusResistConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface ImperiusResistDifficultyParams {
  /** Total number of signals. */
  signalCount: number;
  /** How many of them are trap signals. */
  trapCount: number;
  /** Reaction window per signal in ms (the player must tap or NOT-tap within this). */
  windowMs: number;
}

/** Per-signal type. */
export type SignalKind = 'normal' | 'trap';

export interface ImperiusResistState {
  phase: ImperiusResistPhase;
  /** Sequence of signal kinds (generated at start). */
  signals: SignalKind[];
  /** 0-based current signal index (-1 before first). */
  currentIndex: number;
  /** Per-signal outcome: 'correct' | 'wrong' | 'pending'. */
  results: Array<'correct' | 'wrong' | 'pending'>;
  /** Correct decisions so far (tap on normal OR skip on trap). */
  correctCount: number;
  result: MiniGameResult | null;
}

export type ImperiusResistAction =
  | { type: 'start'; config: ImperiusResistConfig }
  | { type: 'showNext' }
  | { type: 'tap' }
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
