/**
 * Sword Parry — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface SwordParryMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'sword-parry' };
}

export const SWORD_PARRY_MOCK_VARIANTS: SwordParryMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (3 swings, 1.2s wind-up)',
    config: { kind: 'sword-parry', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (4 swings, 0.9s wind-up)',
    config: { kind: 'sword-parry', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (5 swings, 0.6s wind-up)',
    config: { kind: 'sword-parry', difficulty: 'hard' },
  },
];
