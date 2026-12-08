/**
 * Circuit Switches — Engine Types
 *
 * Class B (code-generated pattern; narrative hook optional).
 * 5-7 toggle switches must be flipped into the engine-generated target pattern.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type CircuitSwitchesPhase = 'idle' | 'playing' | 'done';

export interface CircuitSwitchesConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface CircuitSwitchesDifficultyParams {
  switchCount: number;
  /** Attempts allowed. */
  attempts: number;
}

export interface CircuitSwitchesState {
  phase: CircuitSwitchesPhase;
  difficulty: DareDifficulty;
  /** Target pattern (true = on). */
  target: boolean[];
  /** Current player state. */
  switches: boolean[];
  attemptsUsed: number;
  result: MiniGameResult | null;
}

export type CircuitSwitchesAction =
  | { type: 'start'; config: CircuitSwitchesConfig }
  | { type: 'toggle'; index: number }
  | { type: 'submit' }
  | { type: 'cancel' }
  | { type: 'reset' };
