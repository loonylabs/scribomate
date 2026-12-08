/**
 * Circuit Switches — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface CircuitSwitchesMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'circuit-switches' };
}

export const CIRCUIT_SWITCHES_MOCK_VARIANTS: CircuitSwitchesMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (5 switches, 3 tries)',
    config: {
      kind: 'circuit-switches',
      difficulty: 'easy',
      narrativeHook: {
        de: 'Nur die ungeraden müssen leuchten, sagt das Schild.',
        en: 'Only the odd ones must light up, the sign says.',
      },
    },
  },
  {
    id: 'medium',
    label: 'Medium (6 switches, 2 tries)',
    config: { kind: 'circuit-switches', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (7 switches, 1 try)',
    config: { kind: 'circuit-switches', difficulty: 'hard' },
  },
];
