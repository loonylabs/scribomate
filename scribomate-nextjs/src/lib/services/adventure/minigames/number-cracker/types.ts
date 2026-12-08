/**
 * Number Cracker — Engine Types
 *
 * Logic-based code-guessing game. Player enters a 3-digit guess; engine
 * reveals per-digit whether the guess was too high, too low, or correct.
 * Limited tries per difficulty.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type NumberCrackerPhase = 'idle' | 'guessing' | 'done';

export type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type DigitTriple = [Digit, Digit, Digit];
export type DigitHint = 'higher' | 'lower' | 'correct';
export type HintTriple = [DigitHint, DigitHint, DigitHint];

export interface NumberCrackerConfig {
  difficulty: DareDifficulty;
  /** Optional fixed seed for deterministic code generation. */
  seed?: number;
}

export interface NumberCrackerDifficultyParams {
  maxTries: number;
}

export interface GuessEntry {
  digits: DigitTriple;
  hints: HintTriple;
}

export interface NumberCrackerState {
  phase: NumberCrackerPhase;
  /** Hidden target code. Not rendered until the game ends. */
  code: DigitTriple;
  guesses: GuessEntry[];
  triesLeft: number;
  maxTries: number;
  /** Highest count of correctly-guessed digits in a single guess so far. */
  maxCorrectInSingleGuess: number;
  result: MiniGameResult | null;
}

export type NumberCrackerAction =
  | { type: 'start'; config: NumberCrackerConfig }
  | { type: 'submitGuess'; digits: DigitTriple }
  | { type: 'cancel' }
  | { type: 'reset' };
