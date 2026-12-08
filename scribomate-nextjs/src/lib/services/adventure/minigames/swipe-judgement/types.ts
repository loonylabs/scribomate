/**
 * Swipe Judgement — Engine Types
 *
 * Class C tinder-style swipe with a rule. 6/8/10 statements; swipe right
 * if matches rule, left if not.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type SwipeJudgementPhase = 'idle' | 'swiping' | 'done';

export interface SwipeStatement {
  text: LocaleString;
  matchesRule: boolean;
}

export interface SwipeJudgementConfig {
  difficulty: DareDifficulty;
  rulePrompt: LocaleString;
  statements: SwipeStatement[];
}

export interface SwipeJudgementDifficultyParams {
  expectedCount: number;
}

export interface SwipeJudgementState {
  phase: SwipeJudgementPhase;
  rulePrompt: LocaleString;
  statements: SwipeStatement[];
  currentIndex: number;
  decisions: Array<{ direction: 'left' | 'right'; correct: boolean } | null>;
  correctCount: number;
  result: MiniGameResult | null;
}

export type SwipeJudgementAction =
  | { type: 'start'; config: SwipeJudgementConfig }
  | { type: 'swipe'; direction: 'left' | 'right' }
  | { type: 'cancel' }
  | { type: 'reset' };
