/**
 * Lockbox Dial — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface LockboxDialMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'lockbox-dial' };
}

export const LOCKBOX_DIAL_MOCK_VARIANTS: LockboxDialMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (tolerance ±3, 3 tries)',
    config: { kind: 'lockbox-dial', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (tolerance ±2, 2 tries)',
    config: { kind: 'lockbox-dial', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (tolerance ±1, 1 try)',
    config: { kind: 'lockbox-dial', difficulty: 'hard' },
  },
];
