/**
 * Simon Says — Engine
 *
 * Pure-logic reducer for the memory-sequence mini-game. The UI drives
 * timing via setInterval (showStep/showGap actions); the engine itself
 * has no internal timer — it just records state transitions.
 *
 * Outcome mapping:
 *   - All inputs correct (sequence complete)     → success
 *   - >= ceil(length/2) correct before first miss → partial
 *   - Less than half correct                      → fail
 *   - 'cancel' before completion                  → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  SimonSaysAction,
  SimonSaysButton,
  SimonSaysConfig,
  SimonSaysDifficultyParams,
  SimonSaysState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

// ============================================================================
// Difficulty parameters
// ============================================================================

const PARAMS: Record<DareDifficulty, SimonSaysDifficultyParams> = {
  easy:   { sequenceLength: 3, showTimeMs: 900, gapTimeMs: 250 },
  medium: { sequenceLength: 4, showTimeMs: 700, gapTimeMs: 200 },
  hard:   { sequenceLength: 5, showTimeMs: 500, gapTimeMs: 150 },
};

export function getDifficultyParams(difficulty: DareDifficulty): SimonSaysDifficultyParams {
  return PARAMS[difficulty];
}

// ============================================================================
// Sequence generation
// ============================================================================

const BUTTONS: ReadonlyArray<SimonSaysButton> = ['red', 'blue', 'green', 'yellow'];

export function generateSequence(length: number, rng: Rng): SimonSaysButton[] {
  const out: SimonSaysButton[] = [];
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(rng() * BUTTONS.length);
    out.push(BUTTONS[idx]!);
  }
  return out;
}

// ============================================================================
// Initial state
// ============================================================================

export function createInitialState(): SimonSaysState {
  return {
    phase: 'idle',
    sequence: [],
    showingIndex: -1,
    playerInputs: [],
    correctCount: 0,
    result: null,
  };
}

// ============================================================================
// Outcome resolution
// ============================================================================

function resolveOutcome(correctCount: number, sequenceLength: number): MiniGameResult {
  if (correctCount === sequenceLength) {
    return {
      outcome: 'success',
      metadata: { correctInputs: correctCount, totalInputs: sequenceLength },
    };
  }
  const halfThreshold = Math.ceil(sequenceLength / 2);
  if (correctCount >= halfThreshold) {
    return {
      outcome: 'partial',
      metadata: { correctInputs: correctCount, totalInputs: sequenceLength },
    };
  }
  return {
    outcome: 'fail',
    metadata: { correctInputs: correctCount, totalInputs: sequenceLength },
  };
}

// ============================================================================
// Reducer
// ============================================================================

export function reduce(state: SimonSaysState, action: SimonSaysAction): SimonSaysState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const sequence = generateSequence(params.sequenceLength, rng);
      return {
        phase: 'showing',
        sequence,
        showingIndex: -1,  // start with a gap
        playerInputs: [],
        correctCount: 0,
        result: null,
      };
    }

    case 'showStep': {
      if (state.phase !== 'showing') return state;
      if (action.index < 0 || action.index >= state.sequence.length) return state;
      return { ...state, showingIndex: action.index };
    }

    case 'showGap': {
      if (state.phase !== 'showing') return state;
      return { ...state, showingIndex: -1 };
    }

    case 'beginInput': {
      if (state.phase !== 'showing') return state;
      return { ...state, phase: 'input', showingIndex: -1 };
    }

    case 'input': {
      if (state.phase !== 'input') return state;

      const stepIdx = state.playerInputs.length;
      const expected = state.sequence[stepIdx];
      const playerInputs = [...state.playerInputs, action.button];

      if (action.button !== expected) {
        // Wrong input → game ends
        const result = resolveOutcome(state.correctCount, state.sequence.length);
        return {
          ...state,
          phase: 'done',
          playerInputs,
          result,
        };
      }

      // Correct input
      const correctCount = state.correctCount + 1;
      if (correctCount === state.sequence.length) {
        // Sequence complete → success
        const result = resolveOutcome(correctCount, state.sequence.length);
        return {
          ...state,
          phase: 'done',
          playerInputs,
          correctCount,
          result,
        };
      }

      return {
        ...state,
        playerInputs,
        correctCount,
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
        result: {
          outcome: 'fail',
          metadata: {
            correctInputs: state.correctCount,
            totalInputs: state.sequence.length,
          },
        },
      };
    }

    case 'reset':
      return createInitialState();

    default: {
      // Exhaustive check
      const _exhaustive: never = action;
      void _exhaustive;
      return state;
    }
  }
}
