/**
 * Wire Fix — Engine Types
 *
 * 4-wire-to-4-socket permutation puzzle. Player connects each wire to a
 * socket; on Submit the engine reports per-wire correctness. Limited
 * attempts per difficulty.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type WireFixPhase = 'idle' | 'connecting' | 'done';

export type WireIndex = 0 | 1 | 2 | 3;
/** Socket index 0..3 (or null if wire not connected yet). */
export type ConnectionSlot = WireIndex | null;
export type ConnectionTuple = [ConnectionSlot, ConnectionSlot, ConnectionSlot, ConnectionSlot];
export type ConnectionFinal = [WireIndex, WireIndex, WireIndex, WireIndex];
export type CorrectnessTuple = [boolean, boolean, boolean, boolean];

export const WIRE_COUNT = 4;

export interface WireFixConfig {
  difficulty: DareDifficulty;
  /** Optional fixed seed for deterministic target-mapping. */
  seed?: number;
}

export interface WireFixDifficultyParams {
  maxAttempts: number;
  /** Hard time limit for the whole puzzle, in milliseconds. */
  timeLimitMs: number;
}

export interface AttemptEntry {
  connections: ConnectionFinal;
  perWireCorrect: CorrectnessTuple;
  correctCount: number;
}

export interface WireFixState {
  phase: WireFixPhase;
  /** Hidden target mapping: targetMapping[wireIndex] = correct socket index. */
  targetMapping: ConnectionFinal;
  /** Current pending connections (player hasn't submitted yet). */
  currentConnections: ConnectionTuple;
  attempts: AttemptEntry[];
  attemptsLeft: number;
  maxAttempts: number;
  /** Max correctCount achieved across any attempt so far. */
  maxCorrectEver: number;
  /** Hard time limit for the puzzle (UI-managed countdown). */
  timeLimitMs: number;
  result: MiniGameResult | null;
}

export type WireFixAction =
  | { type: 'start'; config: WireFixConfig }
  | { type: 'connect'; wireIndex: WireIndex; socketIndex: WireIndex }
  | { type: 'disconnect'; wireIndex: WireIndex }
  | { type: 'submit' }
  | { type: 'cancel' }
  | { type: 'timeout' }
  | { type: 'reset' };
