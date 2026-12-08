/**
 * Deduction — Sandbox Mock-Data
 *
 * Class C — production reads correctFactText + distractorTexts from
 * skeleton + DeductionConfig. Sandbox bundles a self-contained variant
 * with all three texts pre-resolved.
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';
import type { LocaleString } from '@/shared/types/adventure.types';

export interface DeductionMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'deduction' };
  /** Sandbox-resolved fact text — production reads this from skeleton.knowledgeFacts. */
  correctFactText: LocaleString;
  /** Sandbox-resolved distractors — production reads these from config.distractorTexts. */
  distractorTexts: [LocaleString, LocaleString];
}

export const DEDUCTION_MOCK_VARIANTS: DeductionMockVariant[] = [
  {
    id: 'detective-suspect-easy',
    label: 'Detective: who was at the scene? (easy)',
    config: {
      kind: 'deduction',
      difficulty: 'easy',
      correctFactId: 'fact_suspect_alibi',
      distractorTexts: [
        { de: 'Der Schmied war den ganzen Abend in seiner Werkstatt.', en: 'The blacksmith was in his workshop all evening.' },
        { de: 'Die Köchin hat die Stadt verlassen, bevor das Verbrechen geschah.', en: 'The cook left town before the crime occurred.' },
      ],
      narrativeHook: {
        de: 'Du hast einen entscheidenden Hinweis gehört. Welcher war es?',
        en: 'You overheard a decisive clue. Which was it?',
      },
    },
    correctFactText: {
      de: 'Der Verdächtige wurde am Tatort gesehen, kurz bevor das Licht ausging.',
      en: 'The suspect was seen at the crime scene just before the lights went out.',
    },
    distractorTexts: [
      { de: 'Der Schmied war den ganzen Abend in seiner Werkstatt.', en: 'The blacksmith was in his workshop all evening.' },
      { de: 'Die Köchin hat die Stadt verlassen, bevor das Verbrechen geschah.', en: 'The cook left town before the crime occurred.' },
    ],
  },
  {
    id: 'mystery-ritual-medium',
    label: 'Mystery: the correct ritual phrase (medium, 30s)',
    config: {
      kind: 'deduction',
      difficulty: 'medium',
      correctFactId: 'fact_ritual_phrase',
      distractorTexts: [
        { de: 'Im Namen des Mondes, öffne dich!', en: 'In the name of the moon, open!' },
        { de: 'Bei den drei Sternen — gib frei!', en: 'By the three stars — release!' },
      ],
      narrativeHook: {
        de: 'Welche Worte stehen in der Schriftrolle?',
        en: 'Which words are written in the scroll?',
      },
    },
    correctFactText: {
      de: 'Wo die Sonne untergeht, da spricht die Wahrheit.',
      en: 'Where the sun sets, truth speaks.',
    },
    distractorTexts: [
      { de: 'Im Namen des Mondes, öffne dich!', en: 'In the name of the moon, open!' },
      { de: 'Bei den drei Sternen — gib frei!', en: 'By the three stars — release!' },
    ],
  },
  {
    id: 'mystery-passcode-hard',
    label: 'Mystery: the inspector\'s passcode (hard, 15s)',
    config: {
      kind: 'deduction',
      difficulty: 'hard',
      correctFactId: 'fact_passcode',
      distractorTexts: [
        { de: 'Die Tür kennt nur Vögel.', en: 'The door only knows birds.' },
        { de: 'Eis schmilzt nicht im Winter.', en: 'Ice does not melt in winter.' },
      ],
      narrativeHook: {
        de: 'Was war das richtige Wort?',
        en: 'What was the correct word?',
      },
    },
    correctFactText: {
      de: 'Die Eule sieht alles.',
      en: 'The owl sees everything.',
    },
    distractorTexts: [
      { de: 'Die Tür kennt nur Vögel.', en: 'The door only knows birds.' },
      { de: 'Eis schmilzt nicht im Winter.', en: 'Ice does not melt in winter.' },
    ],
  },
];
