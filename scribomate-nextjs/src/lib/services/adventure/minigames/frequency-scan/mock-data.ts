/**
 * Frequency Scan — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface FrequencyScanMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'frequency-scan' };
}

export const FREQUENCY_SCAN_MOCK_VARIANTS: FrequencyScanMockVariant[] = [
  {
    id: 'plain-easy',
    label: 'Plain Easy (30s, wide zone)',
    config: { kind: 'frequency-scan', difficulty: 'easy' },
  },
  {
    id: 'plain-medium',
    label: 'Plain Medium (20s, narrow zone)',
    config: { kind: 'frequency-scan', difficulty: 'medium' },
  },
  {
    id: 'plain-hard',
    label: 'Plain Hard (15s, very narrow)',
    config: { kind: 'frequency-scan', difficulty: 'hard' },
  },
  {
    id: 'detective-radio-medium',
    label: 'Detective: tune the radio (medium)',
    config: {
      kind: 'frequency-scan',
      difficulty: 'medium',
      narrativeHook: {
        de: 'Das alte Radio knistert. Irgendwo zwischen den Frequenzen sendet jemand …',
        en: 'The old radio crackles. Someone is broadcasting between the frequencies …',
      },
    },
  },
];
