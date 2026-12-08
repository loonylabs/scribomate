/**
 * Deduction — Engine Types
 *
 * Class C mini-game (LLM-content). Player picks the correct KnowledgeFact
 * text from 3 candidates. The "correct" candidate is the actual fact
 * already gained in the adventure (resolved by the caller via skeleton
 * lookup); the 2 "distractor" texts are pre-generated at build time by
 * the LLM and stored in skeleton.
 *
 * Engine itself never holds the fact-id — only the 3 candidate texts +
 * which one is correct (after shuffle). The caller (sandbox or production
 * AdventureGameShell) resolves correctFactText from skeleton before
 * dispatching 'start'.
 *
 * Difficulty: time-limit-only (engine doesn't know about it; UI ticks).
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type DeductionPhase = 'idle' | 'choosing' | 'done';

export interface DeductionConfig {
  difficulty: DareDifficulty;
  /** Optional seed for deterministic option-shuffle (sandbox). */
  seed?: number;
}

export interface DeductionDifficultyParams {
  /** Time limit in ms. `null` = no time limit (easy). */
  timeLimitMs: number | null;
}

export interface DeductionState {
  phase: DeductionPhase;
  /** Three candidate texts in display order (post-shuffle). */
  options: [LocaleString, LocaleString, LocaleString];
  /** Index into `options` that contains the true fact-text. */
  correctIndex: 0 | 1 | 2;
  selectedIndex: 0 | 1 | 2 | null;
  result: MiniGameResult | null;
}

export type DeductionAction =
  | {
      type: 'start';
      config: DeductionConfig;
      correctFactText: LocaleString;
      distractorTexts: [LocaleString, LocaleString];
    }
  | { type: 'selectOption'; index: 0 | 1 | 2 }
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
