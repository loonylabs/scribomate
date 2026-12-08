/**
 * Valve Pressure — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface ValvePressureMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'valve-pressure' };
}

export const VALVE_PRESSURE_MOCK_VARIANTS: ValvePressureMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (target 50, ±5, 5 clicks)',
    config: { kind: 'valve-pressure', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (target 65, ±3, 7 clicks)',
    config: { kind: 'valve-pressure', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (target 73, ±2, 9 clicks)',
    config: { kind: 'valve-pressure', difficulty: 'hard' },
  },
];
