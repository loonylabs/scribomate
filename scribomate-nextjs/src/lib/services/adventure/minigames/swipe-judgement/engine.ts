/**
 * Swipe Judgement — Engine
 *
 * Right-swipe = "matches rule", left-swipe = "doesn't match rule".
 * Outcome: all-correct=success, ≥75%=partial, else=fail.
 */

import type {
  SwipeJudgementAction,
  SwipeJudgementDifficultyParams,
  SwipeJudgementState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, SwipeJudgementDifficultyParams> = {
  easy:   { expectedCount: 6 },
  medium: { expectedCount: 8 },
  hard:   { expectedCount: 10 },
};

export function getDifficultyParams(difficulty: DareDifficulty): SwipeJudgementDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): SwipeJudgementState {
  return {
    phase: 'idle',
    rulePrompt: { de: '', en: '' },
    statements: [],
    currentIndex: 0,
    decisions: [],
    correctCount: 0,
    result: null,
  };
}

function resolveOutcome(state: SwipeJudgementState): MiniGameResult {
  const total = state.statements.length;
  const metadata = { correctInputs: state.correctCount, totalInputs: total };
  if (state.correctCount === total && total > 0) return { outcome: 'success', metadata };
  if (total > 0 && state.correctCount / total >= 0.75) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: SwipeJudgementState, action: SwipeJudgementAction): SwipeJudgementState {
  switch (action.type) {
    case 'start': {
      return {
        phase: 'swiping',
        rulePrompt: action.config.rulePrompt,
        statements: action.config.statements,
        currentIndex: 0,
        decisions: action.config.statements.map(() => null),
        correctCount: 0,
        result: null,
      };
    }
    case 'swipe': {
      if (state.phase !== 'swiping') return state;
      const cur = state.statements[state.currentIndex];
      if (!cur) return state;
      // Right means "matches rule"; if matchesRule is true → correct
      const isCorrect = (action.direction === 'right') === cur.matchesRule;
      const decisions = [...state.decisions];
      decisions[state.currentIndex] = { direction: action.direction, correct: isCorrect };
      const correctCount = state.correctCount + (isCorrect ? 1 : 0);
      const nextIndex = state.currentIndex + 1;
      if (nextIndex >= state.statements.length) {
        const final = { ...state, decisions, correctCount, currentIndex: nextIndex, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final) };
      }
      return { ...state, decisions, correctCount, currentIndex: nextIndex };
    }
    case 'cancel': {
      if (state.phase === 'done') return state;
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final) };
    }
    case 'reset':
      return createInitialState();
    default: {
      const _exhaustive: never = action;
      void _exhaustive;
      return state;
    }
  }
}
