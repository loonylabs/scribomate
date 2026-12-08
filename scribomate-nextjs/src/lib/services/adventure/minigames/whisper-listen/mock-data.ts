/**
 * Whisper Listen — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface WhisperListenMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'whisper-listen' };
}

export const WHISPER_LISTEN_MOCK_VARIANTS: WhisperListenMockVariant[] = [
  {
    id: 'easy',
    label: 'Easy (1 round, 3 candidates)',
    config: { kind: 'whisper-listen', difficulty: 'easy' },
  },
  {
    id: 'medium',
    label: 'Medium (2 rounds, 3 candidates)',
    config: { kind: 'whisper-listen', difficulty: 'medium' },
  },
  {
    id: 'hard',
    label: 'Hard (3 rounds, 4 candidates)',
    config: { kind: 'whisper-listen', difficulty: 'hard' },
  },
];
