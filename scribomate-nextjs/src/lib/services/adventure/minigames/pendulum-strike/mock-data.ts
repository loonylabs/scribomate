/**
 * Pendulum Strike — Sandbox Mock-Data
 *
 * Class A game so configs are minimal (only difficulty). Variants exist
 * primarily for the sandbox-dropdown to be non-empty.
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface PendulumStrikeMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'pendulum-strike' };
}

export const PENDULUM_STRIKE_MOCK_VARIANTS: PendulumStrikeMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (2 streak)',
    config: { kind: 'pendulum-strike', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (3 streak)',
    config: { kind: 'pendulum-strike', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (4 streak)',
    config: { kind: 'pendulum-strike', difficulty: 'hard' },
  },
];
