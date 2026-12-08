/**
 * Insult Duel — Engine Types
 *
 * Class C wit-based mini-game. Opponent throws an insult, player picks
 * the matching comeback under time pressure. Length per difficulty:
 * easy=3, medium=5, hard=7 exchanges. Time per exchange: 10s/7s/5s.
 *
 * Each exchange has 1 correct counter + 3 distractors. Engine shuffles
 * the 4 options at start and tracks which shuffled index is correct.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type InsultDuelPhase = 'idle' | 'exchange' | 'done';

export interface InsultDuelExchange {
  insult: LocaleString;
  correctCounter: LocaleString;
  distractors: [LocaleString, LocaleString, LocaleString];
}

export interface InsultDuelConfig {
  difficulty: DareDifficulty;
  exchanges: InsultDuelExchange[];
  seed?: number;
}

export interface InsultDuelDifficultyParams {
  /** Expected number of exchanges (validation hint; engine accepts any length). */
  expectedExchanges: number;
  /** Time per exchange in ms. */
  timePerExchangeMs: number;
}

export interface InsultDuelState {
  phase: InsultDuelPhase;
  /** Original exchanges (unshuffled). */
  exchanges: InsultDuelExchange[];
  /** Per-exchange: 4-tuple of shuffled options. */
  shuffledOptions: [LocaleString, LocaleString, LocaleString, LocaleString][];
  /** Per-exchange: shuffled-index of the correct counter (0..3). */
  correctIndices: (0 | 1 | 2 | 3)[];
  /** 0-based current exchange index. */
  currentIndex: number;
  /** Per-exchange: player selection, or -1 if timed out / not yet answered. */
  selections: number[];
  correctCount: number;
  result: MiniGameResult | null;
}

export type InsultDuelAction =
  | { type: 'start'; config: InsultDuelConfig }
  | { type: 'selectOption'; index: 0 | 1 | 2 | 3 }
  | { type: 'timeoutExchange' }
  | { type: 'cancel' }
  | { type: 'reset' };
