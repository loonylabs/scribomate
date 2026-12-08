/**
 * Narrator style presets: gender-free (Gemini 3.8 — Google: no age/gender/names in the
 * style, the voice fixes them) and backwards compatible with the retired gender-specific
 * presets that books may still have stored.
 */

import { describe, test, expect } from 'vitest';
import {
  NARRATOR_STYLE_PRESETS,
  getStylePromptPresets,
  resolveNarratorStylePrompt,
} from '@/lib/voice/stylePromptPresets';
import { LEGACY_DEFAULT_NARRATOR_PROMPTS, LEGACY_NARRATOR_PRESETS } from '@/lib/voice/legacyNarratorPresets';
import { getDefaultSingleVoiceStylePrompt } from '@/lib/voice/stylePromptDefaults';

const GENDER_WORDS =
  /\b(weiblich\w*|männlich\w*|mann|frau|female|male|woman|man|she|he)\b|erzählerin\b|sprecherin\b|vorleserin\b|erzähler\b|sprecher\b|vorleser\b/i;

const allPrompts = Object.entries(NARRATOR_STYLE_PRESETS).flatMap(([bookType, byLocale]) =>
  Object.entries(byLocale).flatMap(([locale, list]) =>
    list.map((p, index) => ({ bookType, locale, index, ...p })),
  ),
);

describe('narrator style presets', () => {
  test('there are presets for every book type and both locales', () => {
    for (const byLocale of Object.values(NARRATOR_STYLE_PRESETS)) {
      expect(byLocale.de.length).toBeGreaterThanOrEqual(3);
      expect(byLocale.en.length).toBe(byLocale.de.length);
    }
  });

  test.each(allPrompts)('$bookType/$locale/$label names no gender and has no prefix form', ({ prompt }) => {
    expect(prompt).not.toMatch(GENDER_WORDS);
    expect(prompt).not.toMatch(/den folgenden Text|the following/i);
    expect(prompt.trim().endsWith(':')).toBe(false);
  });

  test('the children\'s-book default is the listening-tested wording', () => {
    expect(getStylePromptPresets('childrens_book' as never, 'de')[0].prompt).toBe(
      'Warm und lebendig wie eine professionelle Kindergeschichten-Erzählstimme, jede Nuance der Szene perfekt interpretierend',
    );
  });

  test('no book type → no presets; the fallback default is gender-free too', () => {
    expect(getStylePromptPresets(null, 'de')).toEqual([]);
    expect(getDefaultSingleVoiceStylePrompt('de')).not.toMatch(GENDER_WORDS);
    expect(getDefaultSingleVoiceStylePrompt('en')).not.toMatch(GENDER_WORDS);
  });
});

describe('resolveNarratorStylePrompt (retired gender-specific presets)', () => {
  const MALE_KIDS_DE =
    'Erzähle den folgenden Text als kuratierter männlicher Kindergeschichtenerzähler, jede Nuance des Textes perfekt interpretierend:';
  const FEMALE_KIDS_DE =
    'Erzähle den folgenden Text als kuratierte weibliche Kindergeschichtenerzählerin, jede Nuance des Textes perfekt interpretierend:';

  test('male and female retired presets both resolve to the same successor', () => {
    const expected = NARRATOR_STYLE_PRESETS.childrens_book.de[0].prompt;
    expect(resolveNarratorStylePrompt(MALE_KIDS_DE, 'childrens_book' as never, 'de')).toBe(expected);
    expect(resolveNarratorStylePrompt(FEMALE_KIDS_DE, 'childrens_book' as never, 'de')).toBe(expected);
  });

  test('every retired preset resolves to a gender-free preset of the same position', () => {
    for (const [text, legacy] of Object.entries(LEGACY_NARRATOR_PRESETS)) {
      const resolved = resolveNarratorStylePrompt(text, null, 'de');
      const successor = (NARRATOR_STYLE_PRESETS as Record<string, Record<string, { prompt: string }[]>>)[
        legacy.bookType
      ][legacy.locale][legacy.index];
      expect(resolved, text).toBe(successor.prompt);
      expect(resolved).not.toMatch(GENDER_WORDS);
    }
  });

  test('the retired texts are exactly the 40 that were stored (nothing lost or duplicated)', () => {
    expect(Object.keys(LEGACY_NARRATOR_PRESETS)).toHaveLength(40);
  });

  test('a user\'s own text is returned unchanged; empty stays null', () => {
    expect(resolveNarratorStylePrompt('Erzähle ganz frei.', 'novel' as never, 'de')).toBe('Erzähle ganz frei.');
    expect(resolveNarratorStylePrompt(null, 'novel' as never, 'de')).toBeNull();
    expect(resolveNarratorStylePrompt('', 'novel' as never, 'de')).toBeNull();
  });

  test('user input that equals an Object.prototype key is not mistaken for a retired preset', () => {
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(resolveNarratorStylePrompt(key, 'novel' as never, 'de')).toBe(key);
    }
  });
});

describe('retired generic default texts and book-type changes', () => {
  const OLD_DEFAULTS = [
    'Erzähle den folgenden Text als männlicher Geschichtenerzähler mit einer tiefen, erfahrenen Stimme:',
    'Erzähle den folgenden Text als weibliche Geschichtenerzählerin:',
    'Narrate the following as a male storyteller with a deep, experienced voice:',
    'Narrate the following as a female storyteller:',
  ];

  test('the twelve retired short_story presets are covered too (they named a gender)', () => {
    const shortStory = [...LEGACY_DEFAULT_NARRATOR_PROMPTS].filter((t) => /atmosphär|präzis|eindringlich|atmospheric|precise male|precise female|intense/.test(t));
    expect(shortStory).toHaveLength(12);
    for (const text of shortStory) {
      const lang = text.startsWith('Narrate') ? 'en' : 'de';
      const resolved = resolveNarratorStylePrompt(text, 'novel' as never, lang);
      expect(resolved, text).toBe(getDefaultSingleVoiceStylePrompt(lang));
      expect(resolved).not.toMatch(GENDER_WORDS);
    }
  });

  test.each(OLD_DEFAULTS)('"%s" (saved by the old dialog for untyped books) no longer survives', (text) => {
    const lang = text.startsWith('Narrate') ? 'en' : 'de';
    const resolved = resolveNarratorStylePrompt(text, null, lang);
    expect(resolved).toBe(getDefaultSingleVoiceStylePrompt(lang));
    expect(resolved).not.toMatch(GENDER_WORDS);
  });

  test('a retired preset saved under another book type is replaced, never returned as is', () => {
    // retired novel/male "Betonend" (index 3) — the children's-book list only has 3 entries
    const betonend = Object.keys(LEGACY_NARRATOR_PRESETS).find(
      (k) => LEGACY_NARRATOR_PRESETS[k].bookType === 'novel' && LEGACY_NARRATOR_PRESETS[k].index === 3 && k.includes('männlicher'),
    )!;
    const resolved = resolveNarratorStylePrompt(betonend, 'childrens_book' as never, 'de');
    expect(resolved).toBe(NARRATOR_STYLE_PRESETS.childrens_book.de[0].prompt);
    expect(resolved).not.toMatch(GENDER_WORDS);
  });
});
