/**
 * Wordle Cipher — Engine
 *
 * Pure reducer. Per-letter feedback uses classic Wordle rules
 * (green = correct position, yellow = wrong position but present,
 *  gray = not in word) with duplicate-letter handling.
 *
 * Outcome:
 *   - guessed in 1-2 tries → success
 *   - guessed within tries budget → partial
 *   - tries exhausted → fail
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  LetterFeedback,
  WordleCipherAction,
  WordleCipherConfig,
  WordleCipherDifficultyParams,
  WordleCipherState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, WordleCipherDifficultyParams> = {
  easy:   { triesPerWord: 6 },
  medium: { triesPerWord: 5 },
  hard:   { triesPerWord: 4 },
};

// Small built-in 5-letter dictionaries. In production this could be
// expanded; for now we cover both locales with ~30 common words each.
const DICTIONARIES: Record<'de' | 'en', string[]> = {
  de: [
    'tisch', 'fluss', 'baeck', 'hueft', 'milch', 'zucke', 'apfel',
    'pirat', 'magie', 'stern', 'mauer', 'krone', 'lampe', 'wagen',
    'kanne', 'tasse', 'ruder', 'segel', 'koenig', 'engel', 'frosch',
    'bauer', 'pilot', 'feuer', 'wasse', 'staub',
  ].filter((w) => w.length === 5),
  en: [
    'table', 'river', 'baker', 'roast', 'mouse', 'sugar', 'apple',
    'pirate', 'magic', 'stars', 'tower', 'crown', 'lamps', 'cargo',
    'kettle', 'plate', 'oars', 'sails', 'kings', 'angel', 'frogs',
    'farms', 'pilot', 'fires', 'water', 'dusty',
  ].filter((w) => w.length === 5),
};

export function getDifficultyParams(difficulty: DareDifficulty): WordleCipherDifficultyParams {
  return PARAMS[difficulty];
}

export function pickWord(locale: 'de' | 'en', rng: () => number): string {
  const dict = DICTIONARIES[locale];
  return dict[Math.floor(rng() * dict.length)] ?? 'stars';
}

export function computeFeedback(guess: string, target: string): LetterFeedback[] {
  const fb: LetterFeedback[] = ['gray', 'gray', 'gray', 'gray', 'gray'];
  const targetChars = target.split('');
  // First pass: greens
  for (let i = 0; i < 5; i++) {
    if (guess[i] === targetChars[i]) {
      fb[i] = 'green';
      targetChars[i] = '_'; // consume
    }
  }
  // Second pass: yellows
  for (let i = 0; i < 5; i++) {
    if (fb[i] === 'green') continue;
    const ch = guess[i];
    if (!ch) continue;
    const idx = targetChars.indexOf(ch);
    if (idx >= 0) {
      fb[i] = 'yellow';
      targetChars[idx] = '_';
    }
  }
  return fb;
}

export function createInitialState(): WordleCipherState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    target: '',
    guesses: [],
    result: null,
  };
}

function resolveOutcome(state: WordleCipherState, params: WordleCipherDifficultyParams, won: boolean): MiniGameResult {
  const metadata = { triesUsed: state.guesses.length };
  if (won && state.guesses.length <= 2) return { outcome: 'success', metadata };
  if (won) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: WordleCipherState, action: WordleCipherAction): WordleCipherState {
  switch (action.type) {
    case 'start': {
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      return {
        phase: 'guessing',
        difficulty: action.config.difficulty,
        target: pickWord(action.config.locale, rng),
        guesses: [],
        result: null,
      };
    }

    case 'guess': {
      if (state.phase !== 'guessing') return state;
      const word = action.word.toLowerCase();
      if (word.length !== 5) return state;
      const feedback = computeFeedback(word, state.target);
      const guesses = [...state.guesses, { word, feedback }];
      const won = feedback.every((f) => f === 'green');
      const params = getDifficultyParams(state.difficulty);
      if (won || guesses.length >= params.triesPerWord) {
        const final = { ...state, guesses, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final, params, won) };
      }
      return { ...state, guesses };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const params = getDifficultyParams(state.difficulty);
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final, params, false) };
    }

    case 'reset':
      return createInitialState();

    default: {
      const _exhaustive: never = action;
      void _exhaustive;
      return state;
    }
  }
}
