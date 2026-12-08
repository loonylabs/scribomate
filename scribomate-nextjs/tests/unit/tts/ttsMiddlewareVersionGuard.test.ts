/**
 * Guard: Gemini 3.8 TTS needs @loonylabs/tts-middleware >= 0.17.1.
 *
 * < 0.17.0 does not know `gemini-3.8-flash-tts` and resolves the `eu` location to
 * `eu-aiplatform.googleapis.com`, which Vertex rejects ("Invalid hostname"). 0.17.0 works
 * but unwraps the 3.8 WAV without checking its format (wrong rate/bit depth would come out
 * at the wrong speed without an error); 0.17.1 checks 24 kHz / 16-bit / mono. The migration
 * 20261102120000_tts_gemini_38_flash_eu.sql switches the premium TTS tier to that model,
 * so the installed middleware must be new enough BEFORE it reaches production.
 */

import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIN = [0, 17, 1];

function parse(v: string): number[] {
  return v.split('-')[0].split('.').map(Number);
}

function atLeast(v: number[], min: number[]): boolean {
  for (let i = 0; i < 3; i++) {
    if (v[i] !== min[i]) return v[i] > min[i];
  }
  return true;
}

describe('tts-middleware version guard (Gemini 3.8 EU)', () => {
  test('installed middleware is >= 0.17.1', () => {
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), 'node_modules/@loonylabs/tts-middleware/package.json'), 'utf8'),
    ) as { version: string };
    expect(atLeast(parse(pkg.version), MIN), `installed ${pkg.version}`).toBe(true);
  });

  test('package.json requires >= 0.17.1', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const range = pkg.dependencies['@loonylabs/tts-middleware'];
    expect(atLeast(parse(range.replace(/^[\^~>=\s]+/, '')), MIN), `range ${range}`).toBe(true);
  });
});
