/**
 * Stress Meter — Engine Types
 *
 * Class C: NPC monologue scrolls sentence by sentence. Player taps
 * "JETZT!" when a lie sentence is shown (those are at liarIndices).
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type StressMeterPhase = 'idle' | 'listening' | 'done';

export interface StressMeterConfig {
  difficulty: DareDifficulty;
  npcName: LocaleString;
  sentences: LocaleString[];
  liarIndices: number[];
}

export interface StressMeterDifficultyParams {
  /** ms per sentence shown. */
  perSentenceMs: number;
  expectedLies: number;
}

export interface StressMeterState {
  phase: StressMeterPhase;
  npcName: LocaleString;
  sentences: LocaleString[];
  liarIndices: number[];
  currentIndex: number;
  /** Indices the player tapped on. */
  tapped: number[];
  result: MiniGameResult | null;
}

export type StressMeterAction =
  | { type: 'start'; config: StressMeterConfig }
  | { type: 'advanceSentence' }
  | { type: 'tap' }
  | { type: 'cancel' }
  | { type: 'reset' };
