/**
 * Stress Meter — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface StressMeterMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'stress-meter' };
}

export const STRESS_METER_MOCK_VARIANTS: StressMeterMockVariant[] = [
  {
    id: 'banker-easy',
    label: 'Banker (2 lies)',
    config: {
      kind: 'stress-meter',
      difficulty: 'easy',
      npcName: { de: 'Herr Krummbeck', en: 'Mr. Crookback' },
      sentences: [
        { de: 'Ich versichere Ihnen, alles ist in bester Ordnung.', en: 'I assure you, everything is in order.' },
        { de: 'Die Bücher wurden am Donnerstag geprüft.', en: 'The books were audited on Thursday.' },
        { de: 'Ich war zur Mittagszeit zu Hause.', en: 'I was at home at lunchtime.' },
        { de: 'Den Schlüssel zur Kammer habe ich nie besessen.', en: 'I never had the key to the chamber.' },
        { de: 'Mein Lager ist vollständig dokumentiert.', en: 'My inventory is fully documented.' },
        { de: 'Meine Kontakte zum Hafenmeister sind rein geschäftlich.', en: 'My contacts with the harbour master are purely business.' },
      ],
      liarIndices: [2, 3],
    },
  },
];
