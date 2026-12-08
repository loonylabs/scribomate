/**
 * Insult Duel — Sandbox Mock-Data
 *
 * Provides full LLM-content mock exchanges so the sandbox can run the
 * game standalone. Production reads exchanges from the skeleton's
 * InsultDuelConfig directly.
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface InsultDuelMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'insult-duel' };
}

// Helper to make pirate-flavored exchanges
function pirate(insult: string, correct: string, d1: string, d2: string, d3: string) {
  return {
    insult: { de: insult, en: insult },
    correctCounter: { de: correct, en: correct },
    distractors: [
      { de: d1, en: d1 },
      { de: d2, en: d2 },
      { de: d3, en: d3 },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  };
}

// Original lines, written for a children's audience: playful teasing about
// pirate things, never about looks or family. The comeback turns the
// opponent's own words around; the distractors miss the point.
const PIRATE_EXCHANGES = [
  pirate(
    'Du fechtest wie ein nasser Wischmopp!',
    'Dann pass gut auf, dass du nicht ausrutschst!',
    'Mein Mopp ist aber trocken.',
    'Wischmopps sind sehr nützlich.',
    'Ich mag lieber Besen.',
  ),
  pirate(
    'Mein Säbel ist schneller als der Wind!',
    'Dann hoffe ich, du kannst ihn auch einholen.',
    'Heute weht gar kein Wind.',
    'Mein Säbel ist aus Holz.',
    'Wind macht mir kalte Ohren.',
  ),
  pirate(
    'Ich habe mehr Stürme bezwungen, als du Sommersprossen hast!',
    'Ich habe keine Sommersprossen — also genau null!',
    'Sommersprossen sind hübsch.',
    'Ich zähle lieber Sterne.',
    'Stürme sind ziemlich nass.',
  ),
  pirate(
    'Mein Papagei redet klüger als du!',
    'Kein Wunder — er hat ja alles von mir gelernt.',
    'Papageien fressen gern Kekse.',
    'Ich habe gar keinen Papagei.',
    'Was hat das mit dem Duell zu tun?',
  ),
  pirate(
    'Meine Kanone ist größer als dein ganzes Boot!',
    'Schade nur, dass sie immer in die falsche Richtung zielt.',
    'Boote schwimmen auf dem Wasser.',
    'Mit Kanonen?',
    'Erzähle das den Möwen.',
  ),
  pirate(
    'Gleich versteckst du dich im Fass mit den sauren Gurken!',
    'Prima, dann habe ich wenigstens etwas zu knabbern!',
    'Gurken sind grün.',
    'Fässer können rollen.',
    'Ich mag keine Gurken.',
  ),
  pirate(
    'Selbst die Möwen lachen, wenn sie dich fechten sehen!',
    'Die lachen nur, weil du deine Augenklappe verkehrt herum trägst.',
    'Möwen lachen ständig wegen des Winds.',
    'Mein Säbel hat schon Stürme bezwungen.',
    'Lachen ist gesund.',
  ),
];

export const INSULT_DUEL_MOCK_VARIANTS: InsultDuelMockVariant[] = [
  {
    id: 'pirate-easy',
    label: 'Pirate Easy (3 exchanges, 10s each)',
    config: {
      kind: 'insult-duel',
      difficulty: 'easy',
      exchanges: PIRATE_EXCHANGES.slice(0, 3),
      narrativeHook: {
        de: 'Der Pirat grinst frech. Dein Säbel nutzt dir hier nichts — nur Worte zählen.',
        en: 'The pirate grins cheekily. Your sword is no use here — only words count.',
      },
    },
  },
  {
    id: 'pirate-medium',
    label: 'Pirate Medium (5 exchanges, 7s each)',
    config: {
      kind: 'insult-duel',
      difficulty: 'medium',
      exchanges: PIRATE_EXCHANGES.slice(0, 5),
    },
  },
  {
    id: 'pirate-hard',
    label: 'Pirate Hard (7 exchanges, 5s each)',
    config: {
      kind: 'insult-duel',
      difficulty: 'hard',
      exchanges: PIRATE_EXCHANGES.slice(0, 7),
    },
  },
];
