/**
 * Number Cracker — Sandbox Mock-Data
 *
 * Class B game — config is minimal (difficulty + optional narrative hook).
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface NumberCrackerMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'number-cracker' };
}

export const NUMBER_CRACKER_MOCK_VARIANTS: NumberCrackerMockVariant[] = [
  {
    id: 'plain-easy',
    label: 'Plain Easy (6 tries)',
    config: { kind: 'number-cracker', difficulty: 'easy' },
  },
  {
    id: 'plain-medium',
    label: 'Plain Medium (4 tries)',
    config: { kind: 'number-cracker', difficulty: 'medium' },
  },
  {
    id: 'plain-hard',
    label: 'Plain Hard (3 tries)',
    config: { kind: 'number-cracker', difficulty: 'hard' },
  },
  {
    id: 'safe-medium',
    label: 'Detective: combination safe (medium)',
    config: {
      kind: 'number-cracker',
      difficulty: 'medium',
      narrativeHook: {
        de: 'Vor dir steht der alte Safe des Inspektors. Drei Ziffern, kein Schlüssel.',
        en: 'The inspector\'s old safe stands before you. Three digits, no key.',
      },
    },
  },
];
