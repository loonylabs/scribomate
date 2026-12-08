/**
 * Contradiction Spotter — Engine Types
 *
 * Class C drag-evidence game. Engine shows NPC claim + a list of fact
 * options (1 truly contradicts + 2-3 distractors). Player taps the
 * contradicting fact.
 *
 * In production: factIds resolve via skeleton.knowledgeFacts.
 */

import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

export type ContradictionSpotterPhase = 'idle' | 'choosing' | 'done';

export interface ContradictionSpotterConfig {
  difficulty: DareDifficulty;
  npcClaim: LocaleString;
  /** All fact texts shuffled (resolved via MiniGameContext in production). */
  factOptions: Array<{ id: string; text: LocaleString }>;
  /** The correct id (must be in factOptions). */
  contradictingFactId: string;
}

export interface ContradictionSpotterState {
  phase: ContradictionSpotterPhase;
  npcClaim: LocaleString;
  factOptions: Array<{ id: string; text: LocaleString }>;
  contradictingFactId: string;
  pickedId: string | null;
  result: MiniGameResult | null;
}

export type ContradictionSpotterAction =
  | { type: 'start'; config: ContradictionSpotterConfig }
  | { type: 'pick'; id: string }
  | { type: 'cancel' }
  | { type: 'reset' };
