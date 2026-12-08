/**
 * Sword Parry — Engine Types
 *
 * Class A direction-counter game. Opponent telegraphs a swing direction,
 * player swipes in the OPPOSITE direction to parry. 3/4/5 swings with
 * 1.2s/0.9s/0.6s wind-up by difficulty.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type SwordParryPhase = 'idle' | 'wind-up' | 'window' | 'done';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface SwordParryConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface SwordParryDifficultyParams {
  /** Number of swings. */
  swingCount: number;
  /** Telegraph time before reaction window opens (ms). */
  windUpMs: number;
  /** Reaction window in ms. */
  reactionMs: number;
}

export interface SwordParryState {
  phase: SwordParryPhase;
  /** Sequence of incoming swing directions. */
  swings: Direction[];
  currentIndex: number;
  /** Per-swing: parried or missed. */
  results: Array<'parried' | 'missed' | 'pending'>;
  correctCount: number;
  result: MiniGameResult | null;
}

export type SwordParryAction =
  | { type: 'start'; config: SwordParryConfig }
  | { type: 'windUpEnd' }
  | { type: 'swipe'; direction: Direction }
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
