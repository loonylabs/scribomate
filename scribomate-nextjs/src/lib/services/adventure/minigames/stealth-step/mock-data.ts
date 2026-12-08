/**
 * Stealth Step — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface StealthStepMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'stealth-step' };
}

export const STEALTH_STEP_MOCK_VARIANTS: StealthStepMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (6 steps, 500-1200ms band)',
    config: { kind: 'stealth-step', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (8 steps, 450-1000ms band)',
    config: { kind: 'stealth-step', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (10 steps, 400-800ms band)',
    config: { kind: 'stealth-step', difficulty: 'hard' },
  },
];
