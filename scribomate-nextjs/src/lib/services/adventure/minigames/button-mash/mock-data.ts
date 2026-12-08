/**
 * Button Mash — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface ButtonMashMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'button-mash' };
}

export const BUTTON_MASH_MOCK_VARIANTS: ButtonMashMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (1 round, wide zone)',
    config: { kind: 'button-mash', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (2 rounds, narrow zone)',
    config: { kind: 'button-mash', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (3 rounds, very narrow)',
    config: { kind: 'button-mash', difficulty: 'hard' },
  },
];
