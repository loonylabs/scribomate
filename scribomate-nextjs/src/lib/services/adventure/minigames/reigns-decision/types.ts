/**
 * Reigns Decision — Engine Types
 *
 * Class C swipe-based decisions; each decision has a "right" side
 * (yields positive outcome).
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type ReignsDecisionPhase = 'idle' | 'deciding' | 'showOutcome' | 'done';

export interface ReignsDecision {
  question: LocaleString;
  leftChoice: LocaleString;
  rightChoice: LocaleString;
  correctSide: 'left' | 'right';
  outcomeText: LocaleString;
}

export interface ReignsDecisionConfig {
  difficulty: DareDifficulty;
  decisions: ReignsDecision[];
}

export interface ReignsDecisionDifficultyParams {
  expectedCount: number;
}

export interface ReignsDecisionState {
  phase: ReignsDecisionPhase;
  decisions: ReignsDecision[];
  currentIndex: number;
  choices: Array<{ side: 'left' | 'right'; correct: boolean } | null>;
  correctCount: number;
  result: MiniGameResult | null;
}

export type ReignsDecisionAction =
  | { type: 'start'; config: ReignsDecisionConfig }
  | { type: 'choose'; side: 'left' | 'right' }
  | { type: 'advance' }
  | { type: 'cancel' }
  | { type: 'reset' };
