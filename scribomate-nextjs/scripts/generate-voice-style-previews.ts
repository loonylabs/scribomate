/**
 * ============================================================================
 * Style previews — Gemini 3.8 Flash-Lite / Flash TTS (EU; --model=lite|flash, default lite), children's-book default preset
 * ============================================================================
 *
 * One sample per offered voice: a short story passage narrated with the default style
 * (the children's-book preset, used for ~95 % of audiobooks). Companion to the neutral
 * per-voice previews (generate-voice-previews-v2.ts). Rendered through the REAL
 * production path (`ttsWrapperService`: model, EU region, style normalisation).
 *
 * The file name is `stylePreviewKey()` + '.mp3' — it contains a hash of style + text, so
 * a changed preset or sample text produces NEW file names (old samples are never
 * reused by mistake; re-run to create them).
 *
 * Output (git-ignored): ./output/previews-v2/de-DE-Gemini38Lite-Story-<hash>-<Voice>.mp3 (Flash: Gemini38)
 *
 * USAGE
 *   cd scribomate-nextjs
 *   npx tsx scripts/generate-voice-style-previews.ts --dry-run
 *   npx tsx scripts/generate-voice-style-previews.ts          # all offered voices
 *   npx tsx scripts/generate-voice-style-previews.ts Kore     # one voice
 *
 * Idempotent: existing files are skipped. Needs GOOGLE_APPLICATION_CREDENTIALS /
 * GOOGLE_CLOUD_PROJECT (.env.local) and @loonylabs/tts-middleware >= 0.17.0.
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { GEMINI_VOICE_NAMES } from '../src/lib/voice/constants';
import {
  STYLE_PREVIEW_TEXT,
  stylePreviewKey,
  stylePreviewStyle,
} from '../src/lib/voice/voicePreviewKeys';
import { PREVIEWS_SUBDIR, modelFromArgs } from './lib/voicePreviewShared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const model = modelFromArgs(process.argv.slice(2));
  const dryRun = process.argv.includes('--dry-run');
  const voiceArg = process.argv.slice(2).find((a) => (GEMINI_VOICE_NAMES as readonly string[]).includes(a));
  const voices = voiceArg ? [voiceArg as (typeof GEMINI_VOICE_NAMES)[number]] : [...GEMINI_VOICE_NAMES];

  const outDir = path.join(__dirname, '../output', PREVIEWS_SUBDIR);
  const style = stylePreviewStyle('de');
  console.log(`Style: ${style}`);
  console.log(`Text:  ${STYLE_PREVIEW_TEXT.de}`);
  console.log(`Voices: ${voices.length}   Output: ${outDir}\n`);

  if (dryRun) {
    for (const v of voices) console.log(`  would write ${stylePreviewKey(v, 'de', model)}.mp3`);
    return;
  }

  const { config } = await import('dotenv');
  config({ path: '.env.local' });
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new Error('GOOGLE_APPLICATION_CREDENTIALS not set');
  fs.mkdirSync(outDir, { recursive: true });

  const { ttsWrapperService } = await import('../src/lib/services/tts/ttsWrapper.service');

  let ok = 0, skip = 0, fail = 0;
  for (const voice of voices) {
    const file = path.join(outDir, `${stylePreviewKey(voice, 'de', model)}.mp3`);
    if (fs.existsSync(file)) {
      console.log(`  skip  ${path.basename(file)}`);
      skip++;
      continue;
    }
    try {
      const res = await ttsWrapperService.synthesize({
        text: STYLE_PREVIEW_TEXT.de,
        voice,
        modelName: model,
        format: 'mp3',
        languageCode: 'de-DE',
        geminiStylePrompt: style,
      });
      fs.writeFileSync(file, res.buffer);
      console.log(`  ok    ${path.basename(file)}  (${(res.audioDurationMs / 1000).toFixed(1)} s)`);
      ok++;
    } catch (e) {
      console.error(`  FAIL  ${voice}: ${e instanceof Error ? e.message : String(e)}`);
      fail++;
    }
  }
  console.log(`\nGenerated: ${ok}   Skipped: ${skip}   Failed: ${fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
