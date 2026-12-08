/**
 * Number Cracker — Engine
 *
 * 3-digit code-guessing game with higher/lower/correct hints per digit.
 * Hidden code generated at 'start' (optionally seeded for sandbox).
 *
 * Outcomes:
 *   - All 3 digits correct → success (auto-end, regardless of triesLeft)
 *   - Tries exhausted, code not cracked, maxCorrectInSingleGuess >= 2 → partial
 *   - Tries exhausted, code not cracked, max correct < 2 → fail
 *   - Cancel before completion → fail
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  Digit,
  DigitHint,
  DigitTriple,
  HintTriple,
  NumberCrackerAction,
  NumberCrackerConfig,
  NumberCrackerDifficultyParams,
  NumberCrackerState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, NumberCrackerDifficultyParams> = {
  easy:   { maxTries: 6 },
  medium: { maxTries: 4 },
  hard:   { maxTries: 3 },
};

export function getDifficultyParams(difficulty: DareDifficulty): NumberCrackerDifficultyParams {
  return PARAMS[difficulty];
}

export function generateCode(rng: () => number): DigitTriple {
  return [
    Math.floor(rng() * 10) as Digit,
    Math.floor(rng() * 10) as Digit,
    Math.floor(rng() * 10) as Digit,
  ];
}

function compareDigit(guess: Digit, target: Digit): DigitHint {
  if (guess === target) return 'correct';
  return guess < target ? 'higher' : 'lower';
}

export function computeHints(guess: DigitTriple, target: DigitTriple): HintTriple {
  return [
    compareDigit(guess[0], target[0]),
    compareDigit(guess[1], target[1]),
    compareDigit(guess[2], target[2]),
  ];
}

function countCorrect(hints: HintTriple): number {
  return hints.filter((h) => h === 'correct').length;
}

export function createInitialState(): NumberCrackerState {
  return {
    phase: 'idle',
    code: [0, 0, 0],
    guesses: [],
    triesLeft: 0,
    maxTries: 0,
    maxCorrectInSingleGuess: 0,
    result: null,
  };
}

function resolveOutcome(
  cracked: boolean,
  maxCorrect: number,
  triesUsed: number,
): MiniGameResult {
  if (cracked) {
    return {
      outcome: 'success',
      metadata: { triesUsed, correctInputs: 3, totalInputs: 3 },
    };
  }
  if (maxCorrect >= 2) {
    return {
      outcome: 'partial',
      metadata: { triesUsed, correctInputs: maxCorrect, totalInputs: 3 },
    };
  }
  return {
    outcome: 'fail',
    metadata: { triesUsed, correctInputs: maxCorrect, totalInputs: 3 },
  };
}

export function reduce(
  state: NumberCrackerState,
  action: NumberCrackerAction,
): NumberCrackerState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const code = generateCode(rng);
      return {
        phase: 'guessing',
        code,
        guesses: [],
        triesLeft: params.maxTries,
        maxTries: params.maxTries,
        maxCorrectInSingleGuess: 0,
        result: null,
      };
    }

    case 'submitGuess': {
      if (state.phase !== 'guessing') return state;
      if (state.triesLeft <= 0) return state;

      const hints = computeHints(action.digits, state.code);
      const correctCount = countCorrect(hints);
      const guesses = [...state.guesses, { digits: action.digits, hints }];
      const maxCorrectInSingleGuess = Math.max(state.maxCorrectInSingleGuess, correctCount);
      const triesLeft = state.triesLeft - 1;

      // Cracked → success regardless of tries
      if (correctCount === 3) {
        return {
          ...state,
          phase: 'done',
          guesses,
          triesLeft,
          maxCorrectInSingleGuess,
          result: resolveOutcome(true, 3, state.maxTries - triesLeft),
        };
      }

      // Out of tries → done with partial/fail
      if (triesLeft === 0) {
        return {
          ...state,
          phase: 'done',
          guesses,
          triesLeft,
          maxCorrectInSingleGuess,
          result: resolveOutcome(false, maxCorrectInSingleGuess, state.maxTries),
        };
      }

      // Keep guessing
      return {
        ...state,
        guesses,
        triesLeft,
        maxCorrectInSingleGuess,
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const triesUsed = state.maxTries - state.triesLeft;
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(false, state.maxCorrectInSingleGuess, triesUsed),
      };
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
