/**
 * Simon Says — Engine Types
 *
 * Pure logic types for the memory-sequence mini-game. UI is in
 * src/components/adventure/minigames/SimonSaysGame.tsx.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type SimonSaysButton = 'red' | 'blue' | 'green' | 'yellow';

export type SimonSaysPhase =
  | 'idle'       // before start
  | 'showing'    // engine is replaying the sequence
  | 'input'      // player is tapping the sequence
  | 'done';      // result resolved

export interface SimonSaysConfig {
  difficulty: DareDifficulty;
  /** Optional seed for deterministic sequence generation (sandbox / replay). */
  seed?: number;
}

/**
 * Difficulty-derived parameters. Centralised so UI + engine + tests
 * use the same numbers.
 */
export interface SimonSaysDifficultyParams {
  sequenceLength: number;
  /** How long each button stays lit during the showing phase (ms). */
  showTimeMs: number;
  /** Gap between successive button lights (ms). */
  gapTimeMs: number;
}

export interface SimonSaysState {
  phase: SimonSaysPhase;
  sequence: SimonSaysButton[];
  /** Index in sequence currently being lit (during 'showing' phase). -1 = gap. */
  showingIndex: number;
  /** Player inputs recorded so far. */
  playerInputs: SimonSaysButton[];
  /** Correct count at the moment phase moved to 'done'. */
  correctCount: number;
  /** Final result; null until phase === 'done'. */
  result: MiniGameResult | null;
}

export type SimonSaysAction =
  | { type: 'start'; config: SimonSaysConfig }
  | { type: 'showStep'; index: number }   // step `index` lit
  | { type: 'showGap' }                    // between steps
  | { type: 'beginInput' }                  // showing phase complete, player's turn
  | { type: 'input'; button: SimonSaysButton }
  | { type: 'cancel' }
  | { type: 'reset' };
