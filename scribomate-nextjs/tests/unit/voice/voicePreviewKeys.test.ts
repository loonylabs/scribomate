/**
 * Style-preview keys carry a hash of style + spoken text, so a changed preset or sample
 * text can never be served by a stale file.
 */

import { describe, test, expect } from 'vitest';
import {
  STYLE_PREVIEW_TEXT,
  fnv1aHex,
  pickerPreviewKey,
  stylePreviewHash,
  stylePreviewKey,
  stylePreviewStyle,
} from '@/lib/voice/voicePreviewKeys';
import { NARRATOR_STYLE_PRESETS, resolveEffectiveNarratorStyle } from '@/lib/voice/stylePromptPresets';
import {
  GEMINI_TTS_FLASH_MODEL, GEMINI_TTS_LITE_MODEL, GEMINI_TTS_MODEL, canonicalTtsModel, isGeminiTtsModel, voicePreviewKey,
} from '@/lib/voice/constants';

describe('stylePreviewKey', () => {
  test('is deterministic and shaped like the other preview keys', () => {
    expect(stylePreviewKey('Kore', 'de')).toBe(stylePreviewKey('Kore', 'de'));
    expect(stylePreviewKey('Kore', 'de')).toMatch(/^de-DE-Gemini38Lite-Story-[0-9a-f]{6}-Kore$/);
  });

  test('differs per voice but shares the hash', () => {
    const a = stylePreviewKey('Kore', 'de');
    const b = stylePreviewKey('Charon', 'de');
    expect(a).not.toBe(b);
    expect(a.split('-')[3]).toBe(b.split('-')[3]);
  });

  test('uses the children\'s-book default preset as style', () => {
    expect(stylePreviewStyle('de')).toBe(NARRATOR_STYLE_PRESETS.childrens_book.de[0].prompt);
  });

  test('FNV-1a matches the reference vectors (browser and scripts must agree)', () => {
    expect(fnv1aHex('')).toBe('811c9dc5');
    expect(fnv1aHex('a')).toBe('e40c292c');
    expect(fnv1aHex('foobar')).toBe('bf9cf968');
  });

  test('the hash reacts to style and to text (a changed preset must change the key)', () => {
    const base = fnv1aHex(`${stylePreviewStyle('de')}\n${STYLE_PREVIEW_TEXT.de}`).slice(0, 6);
    expect(stylePreviewHash('de')).toBe(base);
    expect(fnv1aHex(`${stylePreviewStyle('de')}!\n${STYLE_PREVIEW_TEXT.de}`).slice(0, 6)).not.toBe(base);
    expect(fnv1aHex(`${stylePreviewStyle('de')}\n${STYLE_PREVIEW_TEXT.de}!`).slice(0, 6)).not.toBe(base);
  });
});

describe('pickerPreviewKey — which sample the picker plays', () => {
  const KIDS_DEFAULT = NARRATOR_STYLE_PRESETS.childrens_book.de[0].prompt;

  test('neutral sample (Gemini 3.8) when no narrator style is involved', () => {
    expect(pickerPreviewKey('Kore', 'de')).toBe('de-DE-Gemini38Lite-Kore');
    expect(pickerPreviewKey('Kore', 'de', null)).toBe('de-DE-Gemini38Lite-Kore');
  });

  test('the children\'s-book default style plays the story sample', () => {
    expect(pickerPreviewKey('Kore', 'de', KIDS_DEFAULT)).toBe(stylePreviewKey('Kore', 'de'));
  });

  test('any other style (another preset, the user\'s own text) plays the neutral sample', () => {
    expect(pickerPreviewKey('Kore', 'de', NARRATOR_STYLE_PRESETS.childrens_book.de[1].prompt)).toBe('de-DE-Gemini38Lite-Kore');
    expect(pickerPreviewKey('Kore', 'de', 'Erzähle ganz frei.')).toBe('de-DE-Gemini38Lite-Kore');
  });

  test('English has no previews: German samples, never a key that does not exist', () => {
    expect(pickerPreviewKey('Kore', 'en')).toBe('de-DE-Gemini38Lite-Kore');
    expect(pickerPreviewKey('Kore', 'en', KIDS_DEFAULT)).toBe('de-DE-Gemini38Lite-Kore');
  });
});

describe('resolveEffectiveNarratorStyle — what the export narrates with (and the picker previews)', () => {
  const KIDS = NARRATOR_STYLE_PRESETS.childrens_book.de;

  test('a children\'s book without a stored style uses the default preset → story sample', () => {
    const style = resolveEffectiveNarratorStyle(null, 'childrens_book' as never, 'de');
    expect(style).toBe(KIDS[0].prompt);
    expect(pickerPreviewKey('Kore', 'de', style)).toBe(stylePreviewKey('Kore', 'de'));
  });

  test('a stored retired gender-specific default still counts as the default', () => {
    const retired =
      'Erzähle den folgenden Text als kuratierte weibliche Kindergeschichtenerzählerin, jede Nuance des Textes perfekt interpretierend:';
    const style = resolveEffectiveNarratorStyle(retired, 'childrens_book' as never, 'de');
    expect(pickerPreviewKey('Charon', 'de', style)).toBe(stylePreviewKey('Charon', 'de'));
  });

  test('another preset or custom text → neutral sample', () => {
    expect(pickerPreviewKey('Kore', 'de', resolveEffectiveNarratorStyle(KIDS[2].prompt, 'childrens_book' as never, 'de')))
      .toBe('de-DE-Gemini38Lite-Kore');
    expect(pickerPreviewKey('Kore', 'de', resolveEffectiveNarratorStyle('eigener Text', 'childrens_book' as never, 'de')))
      .toBe('de-DE-Gemini38Lite-Kore');
  });

  test('a novel or an untyped book is not the children\'s default → neutral sample', () => {
    expect(pickerPreviewKey('Kore', 'de', resolveEffectiveNarratorStyle(null, 'novel' as never, 'de')))
      .toBe('de-DE-Gemini38Lite-Kore');
    expect(pickerPreviewKey('Kore', 'de', resolveEffectiveNarratorStyle(null, null, 'de')))
      .toBe('de-DE-Gemini38Lite-Kore');
  });

  test('an English children\'s book narrates with the English default → neutral (German) sample', () => {
    const style = resolveEffectiveNarratorStyle(null, 'childrens_book' as never, 'en');
    expect(style).toBe(NARRATOR_STYLE_PRESETS.childrens_book.en[0].prompt);
    expect(pickerPreviewKey('Kore', 'en', style)).toBe('de-DE-Gemini38Lite-Kore');
  });
});

describe('preview keys are model-aware (Lite for users, Flash for admins)', () => {
  test('the default model is Flash-Lite', () => {
    expect(GEMINI_TTS_MODEL).toBe('gemini-3.8-flash-lite-tts');
  });

  test('Flash keeps its own files, Lite has separate ones', () => {
    expect(voicePreviewKey('Kore', 'de', GEMINI_TTS_FLASH_MODEL)).toBe('de-DE-Gemini38-Kore');
    expect(voicePreviewKey('Kore', 'de', GEMINI_TTS_LITE_MODEL)).toBe('de-DE-Gemini38Lite-Kore');
    expect(stylePreviewKey('Kore', 'de', GEMINI_TTS_FLASH_MODEL)).toMatch(/^de-DE-Gemini38-Story-[0-9a-f]{6}-Kore$/);
    expect(pickerPreviewKey('Kore', 'de', null, GEMINI_TTS_FLASH_MODEL)).toBe('de-DE-Gemini38-Kore');
  });

  test('retired 3.1 names resolve to the default model', () => {
    expect(canonicalTtsModel('gemini-3.1-flash-tts-preview')).toBe(GEMINI_TTS_LITE_MODEL);
    expect(canonicalTtsModel(GEMINI_TTS_FLASH_MODEL)).toBe(GEMINI_TTS_FLASH_MODEL);
    expect(isGeminiTtsModel(GEMINI_TTS_FLASH_MODEL)).toBe(true);
    expect(isGeminiTtsModel(GEMINI_TTS_LITE_MODEL)).toBe(true);
    expect(isGeminiTtsModel('elevenlabs/v3')).toBe(false);
  });
});
