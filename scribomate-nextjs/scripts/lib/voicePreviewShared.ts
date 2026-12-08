/**
 * Shared by `generate-voice-previews-v2.ts` and `compare-gemini-38-styles.ts`:
 * the neutral voice preview is ONE file per voice × locale, so the comparison
 * script's "neutral" variant is the very same file the product will play —
 * generated once, skipped by the other script (idempotent).
 */

import { GEMINI_TTS_FLASH_MODEL, GEMINI_TTS_LITE_MODEL, GEMINI_TTS_MODEL, previewModelTag } from '../../src/lib/voice/constants';

export type PreviewLocale = 'de' | 'en';

export const LANGUAGE_MAP: Record<PreviewLocale, string> = {
  de: 'de-DE',
  en: 'en-US',
};

// Same sentence for every voice → fair timbre comparison. NO inline tags: production
// single-voice text has none, and the model handles them inconsistently per voice
// (measured 2026-11-02: Sulafat spoke "short pause", Umbriel made a "tsch"; the same
// voices were clean without tags). The preview should sound like what users get.
export const DEMO_TEXT: Record<PreviewLocale, string> = {
  de: 'Hi, das ist eine Demo, um dir zu zeigen, wie ich klingen kann. Haha, das ist so witzig. Am liebsten erzähle ich Geschichten, mal ruhig und mal lebhaft, ganz so, wie es zur Szene passt.',
  en: "Hi, this is a demo to show you how I can sound. Haha, that's so funny. I love telling stories, sometimes calm and sometimes lively, whatever fits the scene.",
};

/** File name == `voicePreviewKey()` + '.mp3' (Flash: `Gemini38`, Flash-Lite: `Gemini38Lite`). */
export function previewFilename(voice: string, locale: PreviewLocale, model: string = GEMINI_TTS_MODEL): string {
  return `${LANGUAGE_MAP[locale]}-${previewModelTag(model)}-${voice}.mp3`;
}

/** `--model=flash|lite` (default: the user-facing model, Flash-Lite). */
export function modelFromArgs(args: string[]): string {
  const a = args.find((x) => x.startsWith('--model='))?.slice('--model='.length);
  if (!a) return GEMINI_TTS_MODEL;
  if (a === 'flash') return GEMINI_TTS_FLASH_MODEL;
  if (a === 'lite') return GEMINI_TTS_LITE_MODEL;
  throw new Error(`--model must be flash or lite, got ${a}`);
}

/** Output dir of the neutral previews (git-ignored `output/`). */
export const PREVIEWS_SUBDIR = 'previews-v2';
