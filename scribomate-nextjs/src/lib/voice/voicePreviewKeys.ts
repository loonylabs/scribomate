/**
 * Voice-preview keys for the "narrator style" sample (the default preset of the
 * children's book — used for ~95 % of audiobooks), next to the neutral per-voice preview
 * (`voicePreviewKey()` in constants.ts).
 *
 * The key carries a hash of what the sample was made from (style text + spoken text).
 * Change the preset wording or the sample text and the key changes: the picker then asks
 * for a file that does not exist — the preview does not play (useVoicePreview logs a
 * warning and resets, no error is shown) instead of playing a sample that no longer
 * matches what users get. So: after changing either, regenerate AND upload before deploy.
 */

import type { Locale } from '@/lib/ai/schemas/types';
import { BookType } from '@/shared/config/book-types.config';
import {
  GEMINI_TTS_MODEL, LANGUAGE_MAP, voicePreviewKey, previewLocaleFor, previewModelTag, type GeminiVoice,
} from './constants';
import { getStylePromptPresets } from './stylePromptPresets';

/** Spoken text of the style sample: a short story passage with one line of dialogue. */
export const STYLE_PREVIEW_TEXT: Record<'de', string> = {
  de:
    'Am Rand des großen Waldes stand ein winziges Haus mit einem roten Dach. ' +
    'Darin wohnte Mia, die jeden Abend ihre Laterne anzündete. ' +
    '„Wo seid ihr nur?“, flüsterte sie, als der Himmel dunkel blieb. ' +
    'Da raschelte es im Busch, und ein kleiner Igel sagte leise: „Die Sterne sind müde.“',
};

/** The style the sample is rendered with: the children's-book default preset. */
export function stylePreviewStyle(locale: 'de'): string {
  return getStylePromptPresets(BookType.ChildrensBook, locale)[0].prompt;
}

/** FNV-1a 32-bit, hex. Deterministic and dependency-free, so scripts and browser agree. */
export function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Hash of everything that makes the sample what it is. */
export function stylePreviewHash(locale: 'de'): string {
  return fnv1aHex(`${stylePreviewStyle(locale)}\n${STYLE_PREVIEW_TEXT[locale]}`).slice(0, 6);
}

/**
 * Which sample the voice picker plays for a voice: the neutral one, except when the
 * narrator style in effect is exactly the children's-book default preset — then the
 * sample narrated with that style (what the export will sound like). Any other style
 * (another preset, the user's own text) or language → neutral sample.
 */
export function pickerPreviewKey(
  voice: GeminiVoice,
  locale: Locale,
  effectiveNarratorStyle?: string | null,
  model: string = GEMINI_TTS_MODEL,
): string {
  if (locale === 'de' && effectiveNarratorStyle && effectiveNarratorStyle === stylePreviewStyle('de')) {
    return stylePreviewKey(voice, 'de', model);
  }
  return voicePreviewKey(voice, previewLocaleFor(locale), model);
}

/** Storage key (without `.mp3`) of the style sample of a voice. */
export function stylePreviewKey(
  voice: GeminiVoice,
  locale: Extract<Locale, 'de'>,
  model: string = GEMINI_TTS_MODEL,
): string {
  return `${LANGUAGE_MAP[locale]}-${previewModelTag(model)}-Story-${stylePreviewHash(locale)}-${voice}`;
}
