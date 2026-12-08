/**
 * Gemini voice catalog: classified by ear on Gemini 3.8 (2026-11-02). Only voices that
 * read clearly as male or female are offered; the rest are retired — hidden from the
 * picker but still resolvable so books that already use them keep their narrator.
 */

import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GEMINI_VOICES,
  GEMINI_VOICE_NAMES,
  DEFAULT_SINGLE_TTS_VOICE,
  type GeminiVoice,
} from '@/lib/voice/constants';

const RETIRED = ['Zephyr', 'Puck', 'Gacrux', 'Achird', 'Pulcherrima', 'Vindemiatrix', 'Rasalgethi'] as const;

// Google's official descriptors (Gemini API docs + Vertex Voices API, checked 2026-11-02).
const GOOGLE_CHARACTER: Record<string, string> = {
  Zephyr: 'Bright', Puck: 'Upbeat', Charon: 'Informative', Kore: 'Firm', Leda: 'Youthful',
  Orus: 'Firm', Aoede: 'Breezy', Callirrhoe: 'Easy-going', Autonoe: 'Bright', Enceladus: 'Breathy',
  Iapetus: 'Clear', Umbriel: 'Easy-going', Algieba: 'Smooth', Despina: 'Smooth', Erinome: 'Clear',
  Algenib: 'Gravelly', Rasalgethi: 'Informative', Laomedeia: 'Upbeat', Achernar: 'Soft',
  Alnilam: 'Firm', Schedar: 'Even', Gacrux: 'Mature', Pulcherrima: 'Forward', Achird: 'Friendly',
  Zubenelgenubi: 'Casual', Vindemiatrix: 'Gentle', Sadachbia: 'Lively', Sadaltager: 'Knowledgeable',
  Sulafat: 'Warm',
};

describe('Gemini voice catalog', () => {
  test('every voice is male or female and carries Google\'s own descriptor', () => {
    for (const [name, meta] of Object.entries(GEMINI_VOICES)) {
      expect(['male', 'female'], name).toContain(meta.gender);
      expect(meta.character, name).toBe(GOOGLE_CHARACTER[name]);
    }
  });

  test('the picker offers only non-retired voices; retired ones still resolve', () => {
    for (const v of RETIRED) {
      expect(GEMINI_VOICE_NAMES).not.toContain(v);
      expect(GEMINI_VOICES[v]).toBeDefined();
    }
    expect(GEMINI_VOICE_NAMES).toHaveLength(Object.keys(GEMINI_VOICES).length - RETIRED.length);
  });

  test('both genders are offered, with a usable number of voices each', () => {
    const count = (g: 'male' | 'female') => GEMINI_VOICE_NAMES.filter((v) => GEMINI_VOICES[v].gender === g).length;
    expect(count('female')).toBeGreaterThanOrEqual(8);
    expect(count('male')).toBeGreaterThanOrEqual(8);
  });

  test('the default voices are offered (retired Zephyr must not be the default any more)', () => {
    expect(GEMINI_VOICE_NAMES).toContain(DEFAULT_SINGLE_TTS_VOICE);
    expect(GEMINI_VOICE_NAMES).toContain('Aoede'); // BOOK_AUDIO_DEFAULTS.voice + header default
  });

  test('every offered voice has a name the type system knows', () => {
    const names: GeminiVoice[] = GEMINI_VOICE_NAMES;
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('cfg_models capabilities (migration 20261102120000) mirror the code catalog', () => {
  // TTSSelectionContext reads capabilities.voices / defaultVoice of the active row; the
  // catalog is GEMINI_VOICES in code. A drift here shows wrong names/defaults without error.
  const sql = readFileSync(
    join(process.cwd(), 'supabase/migrations/20261102120000_tts_gemini_38_flash_eu.sql'),
    'utf8',
  );
  const blocks = [...sql.matchAll(/"voices": \[([\s\S]*?)\],\s*"languages"/g)].map((m) => m[1]);
  const voicesOf = (block: string) =>
    [...block.matchAll(/"id": "(\w+)", "name": "\w+", "gender": "(\w+)", "character": "([\w-]+)"/g)].map((m) => ({
      id: m[1], gender: m[2], character: m[3],
    }));

  test('both rows (Flash, Flash-Lite) list exactly the offered voices with the catalog gender and character', () => {
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      const listed = voicesOf(block);
      expect(listed.map((v) => v.id).sort()).toEqual([...GEMINI_VOICE_NAMES].sort());
      for (const v of listed) {
        expect(v.gender, v.id).toBe(GEMINI_VOICES[v.id as GeminiVoice].gender);
        expect(v.character, v.id).toBe(GEMINI_VOICES[v.id as GeminiVoice].character);
      }
    }
  });

  test('defaultVoice equals the code default', () => {
    const defaults = [...sql.matchAll(/"defaultVoice": "(\w+)"/g)].map((m) => m[1]);
    expect(defaults).toEqual([DEFAULT_SINGLE_TTS_VOICE, DEFAULT_SINGLE_TTS_VOICE]);
  });
});
