/**
 * Liar Detector — Engine Types
 *
 * Class C: 4 NPC statements, exactly one is the liar. Player taps the liar.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type LiarDetectorPhase = 'idle' | 'reading' | 'done';

export interface LiarNPC {
  name: LocaleString;
  statement: LocaleString;
  isLiar: boolean;
}

export interface LiarDetectorConfig {
  difficulty: DareDifficulty;
  prompt: LocaleString;
  npcs: [LiarNPC, LiarNPC, LiarNPC, LiarNPC];
}

export interface LiarDetectorState {
  phase: LiarDetectorPhase;
  prompt: LocaleString;
  npcs: [LiarNPC, LiarNPC, LiarNPC, LiarNPC];
  pickedIndex: number | null;
  result: MiniGameResult | null;
}

export type LiarDetectorAction =
  | { type: 'start'; config: LiarDetectorConfig }
  | { type: 'pick'; index: 0 | 1 | 2 | 3 }
  | { type: 'cancel' }
  | { type: 'reset' };
