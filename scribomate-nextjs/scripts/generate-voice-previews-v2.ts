import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { GEMINI_VOICE_NAMES, type GeminiVoice } from '../src/lib/voice/constants';
import { DEMO_TEXT, LANGUAGE_MAP, PREVIEWS_SUBDIR, modelFromArgs, previewFilename, type PreviewLocale } from './lib/voicePreviewShared';

/**
 * ============================================================================
 * Voice Preview Generator V2 — Gemini 3.8 Flash / Flash-Lite TTS (EU)
 * ============================================================================
 *
 * Generates one preview MP3 per Gemini voice × locale using the official
 * Gemini 3.8 single-speaker synthesis (EU); `--model=lite` (default) or `--model=flash`. The demo sentence
 * is plain narration without inline tags (see scripts/lib/voicePreviewShared.ts) so the
 * listener hears the base timbre of each voice. No stylePrompt is prepended — previews start neutral for fair
 * A/B comparison across voices.
 *
 * Output: ./output/previews-v2/{lang}-Gemini38Lite-{Voice}.mp3 (Flash: Gemini38)
 *   e.g. de-DE-Gemini38Lite-Aoede.mp3 (matches `voicePreviewKey()` in constants.ts)
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx tsx scripts/generate-voice-previews-v2.ts          # all 58 files
 *   npx tsx scripts/generate-voice-previews-v2.ts de       # DE only
 *   npx tsx scripts/generate-voice-previews-v2.ts en Kore  # single voice
 *
 * Idempotent: existing files in ./output/previews-v2 are skipped.
 *
 * Upload after generation:
 *   npx tsx scripts/upload-previews-to-supabase.ts --source-dir output/previews-v2
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   - GOOGLE_APPLICATION_CREDENTIALS (path to service account JSON)
 *   - GOOGLE_CLOUD_PROJECT
 *   - @loonylabs/tts-middleware ≥ 0.17.0
 *
 * ============================================================================
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// The picker's voices (retired ones are not offered, so they get no preview).
const GEMINI_VOICES = GEMINI_VOICE_NAMES;

const LOCALES = ['de', 'en'] as const;
type Locale = PreviewLocale;

const MODEL_ID = modelFromArgs(process.argv.slice(2)); // --model=flash|lite (default: lite)
const REGION = 'eu'; // same location as production (GEMINI_TTS_REGION)
const OUTPUT_SUBDIR = PREVIEWS_SUBDIR;

// Lazily-bound middleware (imported after env is loaded).
type SynthesizeFn = (req: unknown) => Promise<{ audio: Buffer }>;
let ttsService: { synthesize: SynthesizeFn } | null = null;
let VERTEX_AI_PROVIDER: unknown = null;

async function loadMiddleware() {
  const middleware = await import('@loonylabs/tts-middleware');
  ttsService = middleware.ttsService as { synthesize: SynthesizeFn };
  // Gemini single-speaker runs on the VERTEX_AI provider (same as dialog).
  VERTEX_AI_PROVIDER = middleware.TTSProvider.VERTEX_AI;
}

async function generateOne(
  voice: GeminiVoice,
  locale: Locale,
  outputDir: string,
): Promise<'ok' | 'skip' | 'fail'> {
  const filename = previewFilename(voice, locale, MODEL_ID);
  const outputPath = path.join(outputDir, filename);

  if (fs.existsSync(outputPath)) {
    console.log(`   ⏭️  ${filename} (already exists)`);
    return 'skip';
  }

  if (!ttsService) throw new Error('Middleware not loaded');

  const request = {
    text: DEMO_TEXT[locale],
    provider: VERTEX_AI_PROVIDER,
    voice: { id: voice },
    audio: { format: 'mp3' },
    providerOptions: {
      model: MODEL_ID,
      region: REGION,
      languageCode: LANGUAGE_MAP[locale],
    },
  };

  try {
    const startTime = Date.now();
    const response = await ttsService.synthesize(request);
    const duration = Date.now() - startTime;

    fs.writeFileSync(outputPath, response.audio);
    console.log(
      `   ✅ ${filename} (${(response.audio.length / 1024).toFixed(1)} KB, ${duration}ms)`,
    );
    return 'ok';
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`   ❌ ${filename}: ${msg}`);
    return 'fail';
  }
}

async function main() {
  const { config: dotenvConfig } = await import('dotenv');
  dotenvConfig({ path: '.env.local' });

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('❌ GOOGLE_APPLICATION_CREDENTIALS not set');
    process.exit(1);
  }

  await loadMiddleware();

  const args = process.argv.slice(2);
  const filterLocale = args.find((a): a is Locale => (LOCALES as readonly string[]).includes(a));
  const filterVoice = args.find((a): a is GeminiVoice =>
    (GEMINI_VOICES as readonly string[]).includes(a),
  );

  const outputDir = path.join(__dirname, '../output', OUTPUT_SUBDIR);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  console.log('='.repeat(60));
  console.log('Voice Preview Generator V2 — Gemini 3.8 TTS (EU)');
  console.log('='.repeat(60));
  console.log(`Model:       ${MODEL_ID}`);
  console.log(`Region:      ${REGION}`);
  console.log(`Voices:      ${GEMINI_VOICES.length}${filterVoice ? ` (filtered: ${filterVoice})` : ''}`);
  console.log(`Locales:     ${LOCALES.length}${filterLocale ? ` (filtered: ${filterLocale})` : ''}`);
  console.log(`Output:      ${outputDir}`);
  console.log('='.repeat(60));

  const locales = filterLocale ? [filterLocale] : [...LOCALES];
  const voices = filterVoice ? [filterVoice] : [...GEMINI_VOICES];

  let ok = 0, skip = 0, fail = 0;

  for (const locale of locales) {
    console.log(`\n📢 ${LANGUAGE_MAP[locale]}`);
    console.log('-'.repeat(40));
    for (const voice of voices) {
      const result = await generateOne(voice, locale, outputDir);
      if (result === 'ok') ok++;
      else if (result === 'skip') skip++;
      else fail++;
      // Light throttle — avoid Vertex AI rate limits.
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(`✅ Generated: ${ok}   ⏭️  Skipped: ${skip}   ❌ Failed: ${fail}`);
  console.log('='.repeat(60));

  if (fail > 0) process.exit(1);
}

main();
