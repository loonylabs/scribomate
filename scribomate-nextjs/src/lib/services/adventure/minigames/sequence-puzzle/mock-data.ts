/**
 * Sequence Puzzle — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface SequencePuzzleMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'sequence-puzzle' };
}

const HAMSTER_STEPS = [
  { id: 'hamster-1', text: { de: 'Käse aus dem Kühlschrank holen', en: 'Get cheese from the fridge' } },
  { id: 'hamster-2', text: { de: 'Käse im Mikrowellen-Strahl schmelzen', en: 'Melt cheese in microwave' } },
  { id: 'hamster-3', text: { de: 'Maus mit dem geschmolzenen Käse anlocken', en: 'Lure mouse with the melted cheese' } },
  { id: 'hamster-4', text: { de: 'Wenn die Wache erschrickt, am Tor vorbeischlüpfen', en: 'When the guard recoils, slip past the gate' } },
  { id: 'hamster-5', text: { de: 'Hinter der Statue verstecken', en: 'Hide behind the statue' } },
  { id: 'hamster-6', text: { de: 'Wache ruft Verstärkung — verschwinden', en: 'Guard calls reinforcements — vanish' } },
];

export const SEQUENCE_PUZZLE_MOCK_VARIANTS: SequencePuzzleMockVariant[] = [
  {
    id: 'hamster-easy',
    label: 'Hamster Easy (4 steps)',
    config: {
      kind: 'sequence-puzzle',
      difficulty: 'easy',
      prompt: { de: 'Lenke die Wache ab.', en: 'Distract the guard.' },
      steps: HAMSTER_STEPS.slice(0, 4),
    },
  },
  {
    id: 'hamster-medium',
    label: 'Hamster Medium (5 steps)',
    config: {
      kind: 'sequence-puzzle',
      difficulty: 'medium',
      prompt: { de: 'Lenke die Wache ab.', en: 'Distract the guard.' },
      steps: HAMSTER_STEPS.slice(0, 5),
    },
  },
  {
    id: 'hamster-hard',
    label: 'Hamster Hard (6 steps)',
    config: {
      kind: 'sequence-puzzle',
      difficulty: 'hard',
      prompt: { de: 'Lenke die Wache ab.', en: 'Distract the guard.' },
      steps: HAMSTER_STEPS,
    },
  },
];
