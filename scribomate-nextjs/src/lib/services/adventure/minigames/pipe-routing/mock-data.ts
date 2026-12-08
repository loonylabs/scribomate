/**
 * Pipe Routing — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface PipeRoutingMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'pipe-routing' };
}

export const PIPE_ROUTING_MOCK_VARIANTS: PipeRoutingMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (4x4, 25s)',
    config: { kind: 'pipe-routing', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (4x4, 18s)',
    config: { kind: 'pipe-routing', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (4x4, 12s)',
    config: { kind: 'pipe-routing', difficulty: 'hard' },
  },
];
