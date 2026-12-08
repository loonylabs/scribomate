/**
 * Spell Duel — Engine Types
 *
 * Class C multi-round counter-spell pick. Opponent casts a spell;
 * player picks the correct counter from 4 options under time pressure.
 * Build-LLM provides exchanges per difficulty: easy=3 / medium=5 / hard=7.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type SpellDuelPhase = 'idle' | 'exchange' | 'done';

export interface SpellDuelExchange {
  attack: LocaleString;
  correctCounter: LocaleString;
  distractors: [LocaleString, LocaleString, LocaleString];
}

export interface SpellDuelConfig {
  difficulty: DareDifficulty;
  exchanges: SpellDuelExchange[];
  seed?: number;
}

export interface SpellDuelDifficultyParams {
  expectedExchanges: number;
  timePerExchangeMs: number;
}

export interface SpellDuelState {
  phase: SpellDuelPhase;
  exchanges: SpellDuelExchange[];
  shuffledOptions: [LocaleString, LocaleString, LocaleString, LocaleString][];
  correctIndices: (0 | 1 | 2 | 3)[];
  currentIndex: number;
  selections: number[];
  correctCount: number;
  result: MiniGameResult | null;
}

export type SpellDuelAction =
  | { type: 'start'; config: SpellDuelConfig }
  | { type: 'selectOption'; index: 0 | 1 | 2 | 3 }
  | { type: 'timeoutExchange' }
  | { type: 'cancel' }
  | { type: 'reset' };
