/**
 * Liar Detector — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface LiarDetectorMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'liar-detector' };
}

export const LIAR_DETECTOR_MOCK_VARIANTS: LiarDetectorMockVariant[] = [
  {
    id: 'cake-theft',
    label: 'Cake Theft (4 NPCs)',
    config: {
      kind: 'liar-detector',
      difficulty: 'easy',
      prompt: { de: 'Wer hat den Kuchen geklaut?', en: 'Who stole the cake?' },
      npcs: [
        { name: { de: 'Anna', en: 'Anna' }, statement: { de: 'Ich war im Garten und habe Tomaten gepflückt.', en: 'I was in the garden picking tomatoes.' }, isLiar: false },
        { name: { de: 'Boris', en: 'Boris' }, statement: { de: 'Ich habe meine Hände nicht in die Nähe der Küche bekommen.', en: 'My hands never went near the kitchen.' }, isLiar: true },
        { name: { de: 'Clara', en: 'Clara' }, statement: { de: 'Ich war im Keller — staubig dort.', en: 'I was in the cellar — dusty.' }, isLiar: false },
        { name: { de: 'Dennis', en: 'Dennis' }, statement: { de: 'Ich habe geschlafen, war müde.', en: 'I was asleep, tired.' }, isLiar: false },
      ],
    },
  },
];
