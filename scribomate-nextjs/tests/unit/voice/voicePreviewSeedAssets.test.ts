/**
 * Guard: every preview the voice picker can request for a normal user ships in the repo
 * (supabase/seed-assets/voice-previews/<key>.mp3), so `npm run setup` can load them into the
 * local `tts-voice-previews` bucket and a fresh fork hears them without any API key.
 * The key list is derived from the same function the picker calls (`pickerPreviewKey`).
 * If this goes red after changing a sample text, style preset or the voice catalog: regenerate
 * the previews and copy them into the folder (the key carries a hash of what was spoken).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { GEMINI_VOICE_NAMES, GEMINI_TTS_MODEL } from '@/lib/voice/constants';
import { pickerPreviewKey, stylePreviewStyle } from '@/lib/voice/voicePreviewKeys';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../supabase/seed-assets/voice-previews');

/** All keys the picker requests: neutral sample + children's-story sample, per offered voice. */
function pickerKeys(): string[] {
  const keys: string[] = [];
  for (const voice of GEMINI_VOICE_NAMES) {
    keys.push(pickerPreviewKey(voice, 'de', null, GEMINI_TTS_MODEL));
    keys.push(pickerPreviewKey(voice, 'de', stylePreviewStyle('de'), GEMINI_TTS_MODEL));
  }
  return keys;
}

describe('voice preview seed assets', () => {
  it('derives two distinct keys per offered voice', () => {
    const keys = pickerKeys();
    expect(keys.length).toBe(GEMINI_VOICE_NAMES.length * 2);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('ships an mp3 for every key the picker requests', () => {
    const missing = pickerKeys().filter((k) => {
      const f = path.join(DIR, `${k}.mp3`);
      return !fs.existsSync(f) || fs.statSync(f).size === 0;
    });
    expect(missing).toEqual([]);
  });
});
