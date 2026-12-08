/**
 * Sequence Puzzle — Engine Types
 *
 * Class C drag-sort. Player arranges 4-6 items in correct order.
 * Build-LLM provides canonical order; engine shuffles for display.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type SequencePuzzlePhase = 'idle' | 'arranging' | 'done';

export interface SequenceStep {
  id: string;
  text: LocaleString;
}

export interface SequencePuzzleConfig {
  difficulty: DareDifficulty;
  prompt: LocaleString;
  steps: SequenceStep[];
  seed?: number;
}

export interface SequencePuzzleDifficultyParams {
  expectedCount: number;
}

export interface SequencePuzzleState {
  phase: SequencePuzzlePhase;
  prompt: LocaleString;
  /** Canonical (correct) order, hidden from player. */
  canonical: SequenceStep[];
  /** Current player-visible order (initially shuffled). */
  arrangement: SequenceStep[];
  /** Number of submit attempts used (max 2). */
  attemptsUsed: number;
  result: MiniGameResult | null;
}

export type SequencePuzzleAction =
  | { type: 'start'; config: SequencePuzzleConfig }
  | { type: 'reorder'; from: number; to: number }
  | { type: 'submit' }
  | { type: 'cancel' }
  | { type: 'reset' };
