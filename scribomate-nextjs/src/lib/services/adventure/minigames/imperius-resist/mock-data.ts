/**
 * Imperius Resist — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface ImperiusResistMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'imperius-resist' };
}

export const IMPERIUS_RESIST_MOCK_VARIANTS: ImperiusResistMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (6 signals, 2 traps)',
    config: { kind: 'imperius-resist', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (8 signals, 3 traps)',
    config: { kind: 'imperius-resist', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (10 signals, 4 traps)',
    config: { kind: 'imperius-resist', difficulty: 'hard' },
  },
];
