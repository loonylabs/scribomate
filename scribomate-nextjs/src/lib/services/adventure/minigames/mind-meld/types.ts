/**
 * Mind Meld — Engine Types
 *
 * Class C progressive disclosure. NPC thinks of target; 3 hints revealed
 * sequentially. Earlier correct guess = more points.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type MindMeldPhase = 'idle' | 'hint' | 'done';

export interface MindMeldConfig {
  difficulty: DareDifficulty;
  prompt: LocaleString;
  hints: [LocaleString, LocaleString, LocaleString];
  candidates: [LocaleString, LocaleString, LocaleString, LocaleString];
  correctIndex: 0 | 1 | 2 | 3;
}

export interface MindMeldState {
  phase: MindMeldPhase;
  prompt: LocaleString;
  hints: [LocaleString, LocaleString, LocaleString];
  candidates: [LocaleString, LocaleString, LocaleString, LocaleString];
  correctIndex: 0 | 1 | 2 | 3;
  /** How many hints player has revealed so far (0..3). */
  hintsRevealed: number;
  pickedIndex: number | null;
  result: MiniGameResult | null;
}

export type MindMeldAction =
  | { type: 'start'; config: MindMeldConfig }
  | { type: 'revealNextHint' }
  | { type: 'guess'; index: 0 | 1 | 2 | 3 }
  | { type: 'cancel' }
  | { type: 'reset' };
