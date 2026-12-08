/**
 * Spell Duel — Sandbox Mock-Data
 *
 * Wizard-themed exchanges; uses generic counter-spell pairs.
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface SpellDuelMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'spell-duel' };
}

const SPELL_EXCHANGES = [
  {
    attack: { de: 'Stupor! (Schock-Strahl)', en: 'Stupor! (shock bolt)' },
    correctCounter: { de: 'Protego! (Schild)', en: 'Protego! (shield)' },
    distractors: [
      { de: 'Lumos! (Licht)', en: 'Lumos! (light)' },
      { de: 'Accio! (Heranziehen)', en: 'Accio! (summon)' },
      { de: 'Wingardium! (Schweben)', en: 'Wingardium! (levitate)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
  {
    attack: { de: 'Incendio! (Feuerstrahl)', en: 'Incendio! (firebolt)' },
    correctCounter: { de: 'Aguamenti! (Wasser)', en: 'Aguamenti! (water)' },
    distractors: [
      { de: 'Riddikulus! (Verspott)', en: 'Riddikulus! (mock)' },
      { de: 'Petrificus! (Versteinern)', en: 'Petrificus! (petrify)' },
      { de: 'Expelliarmus! (Entwaffnen)', en: 'Expelliarmus! (disarm)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
  {
    attack: { de: 'Glacius! (Eisstrahl)', en: 'Glacius! (icebolt)' },
    correctCounter: { de: 'Incendio! (Hitze)', en: 'Incendio! (heat)' },
    distractors: [
      { de: 'Silencio! (Stille)', en: 'Silencio! (silence)' },
      { de: 'Alohomora! (Tür auf)', en: 'Alohomora! (unlock)' },
      { de: 'Revelio! (Enthüllen)', en: 'Revelio! (reveal)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
  {
    attack: { de: 'Tarantallegra! (Tanz-Fluch)', en: 'Tarantallegra! (dance curse)' },
    correctCounter: { de: 'Finite! (Beenden)', en: 'Finite! (end)' },
    distractors: [
      { de: 'Confundus! (Verwirren)', en: 'Confundus! (confuse)' },
      { de: 'Imperio! (Befehl)', en: 'Imperio! (command)' },
      { de: 'Mobilicorpus! (Bewegen)', en: 'Mobilicorpus! (move)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
  {
    attack: { de: 'Sectumsempra! (Schnittfluch)', en: 'Sectumsempra! (cutting curse)' },
    correctCounter: { de: 'Vulnera Sanentur! (Heilen)', en: 'Vulnera Sanentur! (heal)' },
    distractors: [
      { de: 'Avis! (Vögel)', en: 'Avis! (birds)' },
      { de: 'Oppugno! (Angreifen)', en: 'Oppugno! (attack)' },
      { de: 'Reducto! (Sprengen)', en: 'Reducto! (blast)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
  {
    attack: { de: 'Cruciatus! (Schmerz)', en: 'Cruciatus! (pain)' },
    correctCounter: { de: 'Reflecto! (Spiegel)', en: 'Reflecto! (mirror)' },
    distractors: [
      { de: 'Crucio! (Erweitern)', en: 'Crucio! (extend)' },
      { de: 'Diffindo! (Spalten)', en: 'Diffindo! (split)' },
      { de: 'Engorgio! (Vergrößern)', en: 'Engorgio! (enlarge)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
  {
    attack: { de: 'Bombarda! (Sprengsalve)', en: 'Bombarda! (blast)' },
    correctCounter: { de: 'Protego Maxima! (Großschild)', en: 'Protego Maxima! (great shield)' },
    distractors: [
      { de: 'Geminio! (Verdoppeln)', en: 'Geminio! (double)' },
      { de: 'Locomotor! (Bewegen)', en: 'Locomotor! (move)' },
      { de: 'Obscuro! (Verdunkeln)', en: 'Obscuro! (darken)' },
    ] as [{ de: string; en: string }, { de: string; en: string }, { de: string; en: string }],
  },
];

export const SPELL_DUEL_MOCK_VARIANTS: SpellDuelMockVariant[] = [
  {
    id: 'wizard-easy',
    label: 'Wizard Easy (3 exchanges)',
    config: {
      kind: 'spell-duel',
      difficulty: 'easy',
      exchanges: SPELL_EXCHANGES.slice(0, 3),
      narrativeHook: {
        de: 'Der dunkle Magier hebt den Zauberstab — sein erster Spruch leuchtet rot auf.',
        en: 'The dark mage raises his wand — his first spell glows red.',
      },
    },
  },
  {
    id: 'wizard-medium',
    label: 'Wizard Medium (5 exchanges)',
    config: { kind: 'spell-duel', difficulty: 'medium', exchanges: SPELL_EXCHANGES.slice(0, 5) },
  },
  {
    id: 'wizard-hard',
    label: 'Wizard Hard (7 exchanges)',
    config: { kind: 'spell-duel', difficulty: 'hard', exchanges: SPELL_EXCHANGES.slice(0, 7) },
  },
];
