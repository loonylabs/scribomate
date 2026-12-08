/**
 * Swipe Judgement — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface SwipeJudgementMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'swipe-judgement' };
}

const DETECTIVE_RULE = {
  de: 'Wer den Tatort kannte, lügt.',
  en: 'Anyone who knew the crime scene is lying.',
};

const DETECTIVE_STATEMENTS = [
  { text: { de: 'Ich war den ganzen Tag in der Bibliothek.', en: 'I was in the library all day.' }, matchesRule: false },
  { text: { de: 'Ich habe ihn im Garten neben dem Brunnen gesehen.', en: 'I saw him in the garden by the fountain.' }, matchesRule: true },
  { text: { de: 'Ich war nie im Keller.', en: 'I was never in the cellar.' }, matchesRule: false },
  { text: { de: 'Das Tor zur Krypta war offen, als ich vorbeiging.', en: 'The crypt gate was open when I passed.' }, matchesRule: true },
  { text: { de: 'Ich kannte das Opfer kaum.', en: 'I barely knew the victim.' }, matchesRule: false },
  { text: { de: 'Ich erinnere mich an den Geruch — Rauch und Rosen.', en: 'I remember the smell — smoke and roses.' }, matchesRule: true },
  { text: { de: 'Ich war beim Bäcker — nichts gesehen.', en: 'I was at the baker — saw nothing.' }, matchesRule: false },
  { text: { de: 'Der Boden war glatt, ich rutschte fast aus.', en: 'The floor was slick, I almost slipped.' }, matchesRule: true },
  { text: { de: 'Ich schlief um Mitternacht.', en: 'I was asleep at midnight.' }, matchesRule: false },
  { text: { de: 'Da war eine kleine Tür hinter dem Bücherregal.', en: 'A small door behind the bookcase.' }, matchesRule: true },
];

export const SWIPE_JUDGEMENT_MOCK_VARIANTS: SwipeJudgementMockVariant[] = [
  {
    id: 'detective-easy',
    label: 'Detective Easy (6 statements)',
    config: {
      kind: 'swipe-judgement',
      difficulty: 'easy',
      rulePrompt: DETECTIVE_RULE,
      statements: DETECTIVE_STATEMENTS.slice(0, 6),
    },
  },
  {
    id: 'detective-medium',
    label: 'Detective Medium (8 statements)',
    config: {
      kind: 'swipe-judgement',
      difficulty: 'medium',
      rulePrompt: DETECTIVE_RULE,
      statements: DETECTIVE_STATEMENTS.slice(0, 8),
    },
  },
  {
    id: 'detective-hard',
    label: 'Detective Hard (10 statements)',
    config: {
      kind: 'swipe-judgement',
      difficulty: 'hard',
      rulePrompt: DETECTIVE_RULE,
      statements: DETECTIVE_STATEMENTS,
    },
  },
];
