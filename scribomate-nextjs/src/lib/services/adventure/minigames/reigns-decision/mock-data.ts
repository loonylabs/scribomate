/**
 * Reigns Decision — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface ReignsDecisionMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'reigns-decision' };
}

const KING_DECISIONS = [
  {
    question: { de: 'Der Schmuggler bittet um Gnade. Was tust du?', en: 'The smuggler begs for mercy. What do you do?' },
    leftChoice: { de: 'Werfe ihn ins Verlies', en: 'Throw him in the dungeon' },
    rightChoice: { de: 'Lass ihn ziehen', en: 'Let him go' },
    correctSide: 'right' as const,
    outcomeText: { de: 'Er war ein verkleideter Späher — nun ein dankbarer Verbündeter.', en: 'He was a disguised spy — now a grateful ally.' },
  },
  {
    question: { de: 'Die Steuern sinken. Erhöhen?', en: 'Taxes are falling. Raise them?' },
    leftChoice: { de: 'Ja, höhere Steuern', en: 'Yes, raise taxes' },
    rightChoice: { de: 'Nein, das Volk hungert', en: 'No, the people are starving' },
    correctSide: 'right' as const,
    outcomeText: { de: 'Das Volk dankt — und arbeitet wieder gerne.', en: 'The people thank you — and work willingly again.' },
  },
  {
    question: { de: 'Der Magier will den Astralturm besteigen.', en: 'The mage wants to climb the astral tower.' },
    leftChoice: { de: 'Verbiete es', en: 'Forbid it' },
    rightChoice: { de: 'Erlaube es mit Wache', en: 'Allow with a guard' },
    correctSide: 'right' as const,
    outcomeText: { de: 'Er entdeckt ein Komet — das Reich wird gewarnt.', en: 'He spots a comet — the realm is warned.' },
  },
  {
    question: { de: 'Der General will den Krieg gegen den Norden.', en: 'The general wants war on the north.' },
    leftChoice: { de: 'Krieg!', en: 'War!' },
    rightChoice: { de: 'Verhandeln', en: 'Negotiate' },
    correctSide: 'right' as const,
    outcomeText: { de: 'Der Norden überreicht Geschenke statt Schwerter.', en: 'The north sends gifts instead of swords.' },
  },
  {
    question: { de: 'Der Hofnarr fordert ein Festival.', en: 'The jester demands a festival.' },
    leftChoice: { de: 'Festival!', en: 'Festival!' },
    rightChoice: { de: 'Zu teuer', en: 'Too expensive' },
    correctSide: 'left' as const,
    outcomeText: { de: 'Drei Tage feiert das Land — der Ruhm wächst.', en: 'Three days of feast — the realm prospers.' },
  },
];

export const REIGNS_DECISION_MOCK_VARIANTS: ReignsDecisionMockVariant[] = [
  {
    id: 'king-easy',
    label: 'King Easy (3 decisions)',
    config: { kind: 'reigns-decision', difficulty: 'easy', decisions: KING_DECISIONS.slice(0, 3) },
  },
  {
    id: 'king-medium',
    label: 'King Medium (4 decisions)',
    config: { kind: 'reigns-decision', difficulty: 'medium', decisions: KING_DECISIONS.slice(0, 4) },
  },
  {
    id: 'king-hard',
    label: 'King Hard (5 decisions)',
    config: { kind: 'reigns-decision', difficulty: 'hard', decisions: KING_DECISIONS },
  },
];
