/**
 * Code Wheel — Engine Types
 *
 * Class C 3-ring rotational puzzle. Build-LLM provides hint lyric + per-ring
 * symbol list + correct indices.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type CodeWheelPhase = 'idle' | 'rotating' | 'done';

export interface CodeWheelRing {
  symbols: LocaleString[];
  correctIndex: number;
}

export interface CodeWheelConfig {
  difficulty: DareDifficulty;
  hintLyric: LocaleString;
  rings: [CodeWheelRing, CodeWheelRing, CodeWheelRing];
}

export interface CodeWheelDifficultyParams {
  /** Attempts allowed. */
  attempts: number;
}

export interface CodeWheelState {
  phase: CodeWheelPhase;
  hintLyric: LocaleString;
  rings: [CodeWheelRing, CodeWheelRing, CodeWheelRing];
  /** Player's current rotation index per ring. */
  positions: [number, number, number];
  attemptsUsed: number;
  result: MiniGameResult | null;
}

export type CodeWheelAction =
  | { type: 'start'; config: CodeWheelConfig }
  | { type: 'rotateRing'; ring: 0 | 1 | 2; direction: 'cw' | 'ccw' }
  | { type: 'submit' }
  | { type: 'cancel' }
  | { type: 'reset' };
