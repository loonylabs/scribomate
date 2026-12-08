/**
 * Crank Pump — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface CrankPumpMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'crank-pump' };
}

export const CRANK_PUMP_MOCK_VARIANTS: CrankPumpMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (hold 5s)',
    config: { kind: 'crank-pump', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (hold 8s)',
    config: { kind: 'crank-pump', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (hold 12s)',
    config: { kind: 'crank-pump', difficulty: 'hard' },
  },
];
