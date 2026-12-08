/**
 * Mind Meld — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface MindMeldMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'mind-meld' };
}

export const MIND_MELD_MOCK_VARIANTS: MindMeldMockVariant[] = [
  {
    id: 'animal',
    label: 'Animal (rabbit)',
    config: {
      kind: 'mind-meld',
      difficulty: 'easy',
      prompt: { de: 'An welches Tier denkt der Magier?', en: 'Which animal is the mage thinking of?' },
      hints: [
        { de: 'Es ist klein und hat Fell.', en: 'It is small and furry.' },
        { de: 'Es liebt Karotten.', en: 'It loves carrots.' },
        { de: 'Es hat lange Ohren.', en: 'It has long ears.' },
      ],
      candidates: [
        { de: 'Eichhörnchen', en: 'Squirrel' },
        { de: 'Hase', en: 'Rabbit' },
        { de: 'Maus', en: 'Mouse' },
        { de: 'Igel', en: 'Hedgehog' },
      ],
      correctIndex: 1,
    },
  },
];
