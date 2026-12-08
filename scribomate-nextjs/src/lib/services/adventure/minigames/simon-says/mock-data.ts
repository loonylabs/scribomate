/**
 * Simon Says — Sandbox Mock-Data
 *
 * Variants shown in the /admin/minigames/simon-says sandbox dropdown.
 * Each variant exercises a different difficulty + (optional) narrative-hook
 * combo. The `seed` is fixed so the same variant always produces the same
 * sequence — useful for screenshots and repeatable bug-reports.
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface SimonSaysMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'simon-says' };
  /** Engine-side seed override (passed through SimonSaysConfig.seed). */
  seed?: number;
}

export const SIMON_SAYS_MOCK_VARIANTS: SimonSaysMockVariant[] = [
  {
    id: 'plain-easy',
    label: 'Plain Easy (no hook)',
    config: { kind: 'simon-says', difficulty: 'easy' },
    seed: 1,
  },
  {
    id: 'plain-medium',
    label: 'Plain Medium (no hook)',
    config: { kind: 'simon-says', difficulty: 'medium' },
    seed: 2,
  },
  {
    id: 'plain-hard',
    label: 'Plain Hard (no hook)',
    config: { kind: 'simon-says', difficulty: 'hard' },
    seed: 3,
  },
  {
    id: 'detective-clue-medium',
    label: 'Detective: memorise the suspect\'s ring colors',
    config: {
      kind: 'simon-says',
      difficulty: 'medium',
      narrativeHook: {
        de: 'Du beobachtest, wie der Verdächtige die Farben seiner Ringe in einer bestimmten Reihenfolge berührt.',
        en: 'You watch the suspect touch his rings in a specific order.',
      },
    },
    seed: 42,
  },
  {
    id: 'mystery-glyphs-hard',
    label: 'Mystery: forbidden glyphs flash on the stone',
    config: {
      kind: 'simon-says',
      difficulty: 'hard',
      narrativeHook: {
        de: 'Auf dem alten Stein leuchten die Glyphen kurz auf. Du musst dir die Reihenfolge merken.',
        en: 'Ancient glyphs flash on the stone. You must memorise the order.',
      },
    },
    seed: 99,
  },
];
