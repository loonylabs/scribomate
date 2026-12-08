/**
 * Contradiction Spotter — Sandbox Mock-Data
 *
 * In the sandbox we embed factOptions directly (production resolves via
 * skeleton-context lookup).
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface ContradictionSpotterMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'contradiction-spotter' };
  /** Sandbox helper to build factOptions list at runtime. */
  factOptions: Array<{ id: string; text: { de: string; en: string } }>;
}

export const CONTRADICTION_SPOTTER_MOCK_VARIANTS: ContradictionSpotterMockVariant[] = [
  {
    id: 'alibi-cake',
    label: 'Alibi (Library)',
    config: {
      kind: 'contradiction-spotter',
      difficulty: 'easy',
      npcClaim: { de: 'Ich war den ganzen Abend in der Bibliothek.', en: 'I was in the library all evening.' },
      contradictingFactId: 'fact-fingerprint',
      distractorFactIds: ['fact-weather', 'fact-bell'],
    },
    factOptions: [
      { id: 'fact-fingerprint', text: { de: 'Sein Fingerabdruck wurde am Kuchen gefunden.', en: 'His fingerprint was found on the cake.' } },
      { id: 'fact-weather', text: { de: 'Es hat den ganzen Abend geregnet.', en: 'It rained all evening.' } },
      { id: 'fact-bell', text: { de: 'Die Glocke schlug um 8 Uhr.', en: 'The bell rang at 8.' } },
    ],
  },
];
