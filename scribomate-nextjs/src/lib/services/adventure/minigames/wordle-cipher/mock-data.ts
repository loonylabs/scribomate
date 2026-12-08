/**
 * Wordle Cipher — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface WordleCipherMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'wordle-cipher' };
}

export const WORDLE_CIPHER_MOCK_VARIANTS: WordleCipherMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (6 tries)',
    config: { kind: 'wordle-cipher', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (5 tries)',
    config: { kind: 'wordle-cipher', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (4 tries)',
    config: { kind: 'wordle-cipher', difficulty: 'hard' },
  },
];
