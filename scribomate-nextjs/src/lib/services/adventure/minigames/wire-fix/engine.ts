/**
 * Wire Fix — Engine
 *
 * 4-wire-to-4-socket permutation. Engine maintains current pending
 * connections (mutated by connect/disconnect) and an attempt history
 * (frozen on submit). Each socket can only be connected to ONE wire at
 * a time — connecting a wire to a socket that already holds another
 * wire silently disconnects that other wire.
 *
 * Outcomes:
 *   - submit with all 4 correct → success (auto-end)
 *   - attempts exhausted, maxCorrectEver >= 1 → partial
 *   - attempts exhausted, maxCorrectEver === 0 → fail
 *   - cancel before completion → outcome by current maxCorrectEver
 *
 * Note on partial-threshold: a 4-element permutation has no "3 of 4"
 * outcome — if 3 wires are right, the 4th must also be right. So the
 * realistic partial-credit floor is 1 or 2 correct.
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  AttemptEntry,
  ConnectionFinal,
  ConnectionTuple,
  CorrectnessTuple,
  WireFixAction,
  WireFixConfig,
  WireFixDifficultyParams,
  WireFixState,
  WireIndex,
} from './types';
import { WIRE_COUNT } from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, WireFixDifficultyParams> = {
  easy:   { maxAttempts: 6, timeLimitMs: 80_000 },
  medium: { maxAttempts: 5, timeLimitMs: 65_000 },
  hard:   { maxAttempts: 4, timeLimitMs: 50_000 },
};

export function getDifficultyParams(difficulty: DareDifficulty): WireFixDifficultyParams {
  return PARAMS[difficulty];
}

/**
 * All 24 permutations of [0, 1, 2, 3]. Index 0 is identity → excluded
 * from `generateTargetMapping` so the puzzle is never trivial.
 */
const ALL_PERMS: ReadonlyArray<ConnectionFinal> = [
  [0, 1, 2, 3], // identity — skipped
  [0, 1, 3, 2],
  [0, 2, 1, 3],
  [0, 2, 3, 1],
  [0, 3, 1, 2],
  [0, 3, 2, 1],
  [1, 0, 2, 3],
  [1, 0, 3, 2],
  [1, 2, 0, 3],
  [1, 2, 3, 0],
  [1, 3, 0, 2],
  [1, 3, 2, 0],
  [2, 0, 1, 3],
  [2, 0, 3, 1],
  [2, 1, 0, 3],
  [2, 1, 3, 0],
  [2, 3, 0, 1],
  [2, 3, 1, 0],
  [3, 0, 1, 2],
  [3, 0, 2, 1],
  [3, 1, 0, 2],
  [3, 1, 2, 0],
  [3, 2, 0, 1],
  [3, 2, 1, 0],
];

/**
 * Random non-identity permutation [a, b, c, d] of [0, 1, 2, 3].
 */
export function generateTargetMapping(rng: () => number): ConnectionFinal {
  // 24 permutations; index 0 is identity → exclude (pick from 1..23).
  const idx = 1 + Math.floor(rng() * (ALL_PERMS.length - 1));
  return ALL_PERMS[idx] ?? ALL_PERMS[1]!;
}

export function createInitialState(): WireFixState {
  return {
    phase: 'idle',
    targetMapping: [0, 1, 2, 3],
    currentConnections: [null, null, null, null],
    attempts: [],
    attemptsLeft: 0,
    maxAttempts: 0,
    maxCorrectEver: 0,
    timeLimitMs: 0,
    result: null,
  };
}

function isAllConnected(c: ConnectionTuple): c is ConnectionFinal {
  return c[0] !== null && c[1] !== null && c[2] !== null && c[3] !== null;
}

function evaluateConnections(
  guess: ConnectionFinal,
  target: ConnectionFinal,
): { perWire: CorrectnessTuple; correctCount: number } {
  const perWire: CorrectnessTuple = [
    guess[0] === target[0],
    guess[1] === target[1],
    guess[2] === target[2],
    guess[3] === target[3],
  ];
  return { perWire, correctCount: perWire.filter(Boolean).length };
}

function resolveOutcome(
  cracked: boolean,
  maxCorrect: number,
  attemptsUsed: number,
): MiniGameResult {
  if (cracked) {
    return {
      outcome: 'success',
      metadata: { triesUsed: attemptsUsed, correctInputs: WIRE_COUNT, totalInputs: WIRE_COUNT },
    };
  }
  if (maxCorrect >= 1) {
    return {
      outcome: 'partial',
      metadata: { triesUsed: attemptsUsed, correctInputs: maxCorrect, totalInputs: WIRE_COUNT },
    };
  }
  return {
    outcome: 'fail',
    metadata: { triesUsed: attemptsUsed, correctInputs: maxCorrect, totalInputs: WIRE_COUNT },
  };
}

export function reduce(state: WireFixState, action: WireFixAction): WireFixState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const targetMapping = generateTargetMapping(rng);
      return {
        phase: 'connecting',
        targetMapping,
        currentConnections: [null, null, null, null],
        attempts: [],
        attemptsLeft: params.maxAttempts,
        maxAttempts: params.maxAttempts,
        maxCorrectEver: 0,
        timeLimitMs: params.timeLimitMs,
        result: null,
      };
    }

    case 'connect': {
      if (state.phase !== 'connecting') return state;
      // Disconnect any other wire currently holding this socket
      const updated: ConnectionTuple = [...state.currentConnections] as ConnectionTuple;
      for (let i = 0; i < WIRE_COUNT; i++) {
        if (updated[i] === action.socketIndex) updated[i] = null;
      }
      updated[action.wireIndex] = action.socketIndex;
      return { ...state, currentConnections: updated };
    }

    case 'disconnect': {
      if (state.phase !== 'connecting') return state;
      const updated: ConnectionTuple = [...state.currentConnections] as ConnectionTuple;
      updated[action.wireIndex] = null;
      return { ...state, currentConnections: updated };
    }

    case 'submit': {
      if (state.phase !== 'connecting') return state;
      if (!isAllConnected(state.currentConnections)) return state;
      const guess = state.currentConnections;
      const { perWire, correctCount } = evaluateConnections(guess, state.targetMapping);
      const entry: AttemptEntry = {
        connections: [...guess] as ConnectionFinal,
        perWireCorrect: perWire,
        correctCount,
      };
      const attempts = [...state.attempts, entry];
      const maxCorrectEver = Math.max(state.maxCorrectEver, correctCount);
      const attemptsLeft = state.attemptsLeft - 1;

      // Cracked → success
      if (correctCount === WIRE_COUNT) {
        return {
          ...state,
          phase: 'done',
          attempts,
          attemptsLeft,
          maxCorrectEver,
          result: resolveOutcome(true, WIRE_COUNT, state.maxAttempts - attemptsLeft),
        };
      }

      // Out of attempts → resolve
      if (attemptsLeft === 0) {
        return {
          ...state,
          phase: 'done',
          attempts,
          attemptsLeft,
          maxCorrectEver,
          result: resolveOutcome(false, maxCorrectEver, state.maxAttempts),
        };
      }

      // Keep trying — but reset current connections so the player can try a new permutation
      return {
        ...state,
        attempts,
        attemptsLeft,
        maxCorrectEver,
        currentConnections: [null, null, null, null],
      };
    }

    case 'cancel':
    case 'timeout': {
      if (state.phase === 'done') return state;
      const attemptsUsed = state.maxAttempts - state.attemptsLeft;
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(false, state.maxCorrectEver, attemptsUsed),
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
