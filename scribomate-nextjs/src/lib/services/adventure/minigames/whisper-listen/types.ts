/**
 * Whisper Listen — Engine Types
 *
 * Class B audio-FREE pattern game. Engine displays an animated waveform
 * pattern (CSS height bars sequence). Player then picks the matching
 * pattern from 3-4 candidate visualizations.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type WhisperListenPhase = 'idle' | 'watching' | 'picking' | 'done';

export interface WhisperListenConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface WhisperListenDifficultyParams {
  /** Number of bars per pattern. */
  patternLength: number;
  /** Pixels-tall range for bars: max amplitude. */
  candidateCount: number;
  /** Total rounds. */
  rounds: number;
}

export interface WhisperPattern {
  /** Array of heights in 0..1. */
  bars: number[];
}

export interface WhisperListenState {
  phase: WhisperListenPhase;
  difficulty: DareDifficulty;
  /** Current round (0-indexed). */
  round: number;
  /** Per-round: the canonical pattern. */
  patterns: WhisperPattern[];
  /** Per-round: 3-4 candidate patterns; correctIndex is the canonical one. */
  candidates: WhisperPattern[][];
  correctIndices: number[];
  /** Per-round outcome. */
  results: Array<'correct' | 'wrong' | 'pending'>;
  correctCount: number;
  result: MiniGameResult | null;
}

export type WhisperListenAction =
  | { type: 'start'; config: WhisperListenConfig }
  | { type: 'finishedWatching' }
  | { type: 'pick'; index: number }
  | { type: 'cancel' }
  | { type: 'reset' };
