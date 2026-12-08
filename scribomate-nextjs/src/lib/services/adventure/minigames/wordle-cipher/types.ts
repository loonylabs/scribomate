/**
 * Wordle Cipher — Engine Types
 *
 * Class B 5-letter word guess with green/yellow/gray feedback. Engine
 * picks the target word from a small locale-specific dictionary.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type WordleCipherPhase = 'idle' | 'guessing' | 'done';

export type LetterFeedback = 'green' | 'yellow' | 'gray';

export interface WordleCipherConfig {
  difficulty: DareDifficulty;
  /** Locale to pick word from. */
  locale: 'de' | 'en';
  seed?: number;
}

export interface WordleCipherDifficultyParams {
  triesPerWord: number;
}

export interface WordleGuess {
  /** Lower-case 5-letter string. */
  word: string;
  /** Per-letter feedback (5 entries). */
  feedback: LetterFeedback[];
}

export interface WordleCipherState {
  phase: WordleCipherPhase;
  difficulty: DareDifficulty;
  /** Lower-case 5-letter target. */
  target: string;
  guesses: WordleGuess[];
  result: MiniGameResult | null;
}

export type WordleCipherAction =
  | { type: 'start'; config: WordleCipherConfig }
  | { type: 'guess'; word: string }
  | { type: 'cancel' }
  | { type: 'reset' };
