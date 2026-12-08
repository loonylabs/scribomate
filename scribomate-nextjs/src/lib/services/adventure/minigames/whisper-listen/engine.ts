/**
 * Whisper Listen — Engine
 *
 * Pure reducer. Per round: engine generates one canonical pattern + (N-1)
 * distractors. Player watches the canonical, then picks among shuffled
 * candidates.
 *
 * Outcome:
 *   - All correct → success
 *   - ≥half correct → partial
 *   - else → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  WhisperListenAction,
  WhisperListenConfig,
  WhisperListenDifficultyParams,
  WhisperListenState,
  WhisperPattern,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, WhisperListenDifficultyParams> = {
  easy:   { patternLength: 5, candidateCount: 3, rounds: 3 },
  medium: { patternLength: 6, candidateCount: 4, rounds: 4 },
  hard:   { patternLength: 8, candidateCount: 4, rounds: 5 },
};

export function getDifficultyParams(difficulty: DareDifficulty): WhisperListenDifficultyParams {
  return PARAMS[difficulty];
}

export function generatePattern(length: number, rng: Rng): WhisperPattern {
  return { bars: Array.from({ length }, () => 0.1 + rng() * 0.9) };
}

export function patternsEqual(a: WhisperPattern, b: WhisperPattern): boolean {
  if (a.bars.length !== b.bars.length) return false;
  for (let i = 0; i < a.bars.length; i++) {
    if (Math.abs(a.bars[i]! - b.bars[i]!) > 1e-9) return false;
  }
  return true;
}

function shuffleCandidates(
  correct: WhisperPattern,
  distractors: WhisperPattern[],
  rng: Rng,
): { candidates: WhisperPattern[]; correctIndex: number } {
  const all: WhisperPattern[] = [correct, ...distractors];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  const correctIndex = all.findIndex((p) => patternsEqual(p, correct));
  return { candidates: all, correctIndex };
}

export function createInitialState(): WhisperListenState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    round: 0,
    patterns: [],
    candidates: [],
    correctIndices: [],
    results: [],
    correctCount: 0,
    result: null,
  };
}

function resolveOutcome(state: WhisperListenState): MiniGameResult {
  const total = state.patterns.length;
  const metadata = { correctInputs: state.correctCount, totalInputs: total };
  if (state.correctCount === total && total > 0) return { outcome: 'success', metadata };
  if (total > 0 && state.correctCount >= Math.ceil(total / 2)) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: WhisperListenState, action: WhisperListenAction): WhisperListenState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const patterns: WhisperPattern[] = [];
      const candidates: WhisperPattern[][] = [];
      const correctIndices: number[] = [];
      for (let r = 0; r < params.rounds; r++) {
        const correct = generatePattern(params.patternLength, rng);
        const distractors: WhisperPattern[] = [];
        for (let d = 0; d < params.candidateCount - 1; d++) {
          distractors.push(generatePattern(params.patternLength, rng));
        }
        const shuffled = shuffleCandidates(correct, distractors, rng);
        patterns.push(correct);
        candidates.push(shuffled.candidates);
        correctIndices.push(shuffled.correctIndex);
      }
      return {
        phase: 'watching',
        difficulty: action.config.difficulty,
        round: 0,
        patterns,
        candidates,
        correctIndices,
        results: new Array(params.rounds).fill('pending'),
        correctCount: 0,
        result: null,
      };
    }

    case 'finishedWatching': {
      if (state.phase !== 'watching') return state;
      return { ...state, phase: 'picking' };
    }

    case 'pick': {
      if (state.phase !== 'picking') return state;
      const isCorrect = action.index === state.correctIndices[state.round];
      const results = [...state.results];
      results[state.round] = isCorrect ? 'correct' : 'wrong';
      const correctCount = state.correctCount + (isCorrect ? 1 : 0);
      const nextRound = state.round + 1;
      if (nextRound >= state.patterns.length) {
        const final = { ...state, results, correctCount, round: nextRound, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final) };
      }
      return { ...state, results, correctCount, round: nextRound, phase: 'watching' };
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
