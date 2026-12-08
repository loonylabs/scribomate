/**
 * Rune Trace — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface RuneTraceMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'rune-trace' };
}

export const RUNE_TRACE_MOCK_VARIANTS: RuneTraceMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (4 waypoints)',
    config: { kind: 'rune-trace', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (6 waypoints)',
    config: { kind: 'rune-trace', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (8 waypoints)',
    config: { kind: 'rune-trace', difficulty: 'hard' },
  },
];
