import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

/**
 * ============================================================================
 * Kinderbuch Style Prompt Experiment (Gemini Flash TTS)
 * ============================================================================
 *
 * Generates audio snippets with different style prompts × female voices
 * to find the best combination for children's books (ages 4-9).
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx ts-node scripts/experiment-kinderbuch-styles.ts              # All combinations
 *   npx ts-node scripts/experiment-kinderbuch-styles.ts Aoede        # Single voice
 *   npx ts-node scripts/experiment-kinderbuch-styles.ts warm-gentle  # Single style
 *   npx ts-node scripts/experiment-kinderbuch-styles.ts Aoede warm-gentle  # One combo
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   ./output/style-experiments/{voice}--{style}.mp3
 *   ./output/style-experiments/_index.txt   (overview of all combinations)
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   1. GOOGLE_APPLICATION_CREDENTIALS pointing to service account JSON
 *   2. .env.local with required keys
 *
 * ============================================================================
 */

let ttsService: any;
let TTSProvider: any;

// =============================================================================
// Test Text — Hannes der Hai (German, ages 4-9)
// Contains: narration, dialogue (2 characters), onomatopoeia, emotion
// =============================================================================

const TEST_TEXT = `Hannes, der große, gemütliche Hai, beobachtete das Spektakel mit einem breiten Lächeln. Seine graue Haut schimmerte silbern im Licht. Doch heute fühlte er sich ein bisschen wie ein schweres, weiches Sofakissen. Er mochte die Farben der Korallen, die in Pink, Orange und leuchtendem Gelb wiegten, aber das ständige Hin und Her machte ihn ein wenig müde.

'Ach', seufzte er und eine kleine Luftblase stieg aus seinem Maul auf. 'Müssen denn immer alle so viel zappeln? Es wäre so schön, einfach mal ganz still zu liegen.'

Er schaute hinunter zu einem großen, runden Stein, der unbeweglich am Rande eines Korallenriffs ruhte. Der Stein musste nicht mit den Flossen schlagen. Er musste nicht gegen die sanfte Strömung anschwimmen. Er lag einfach nur da und genoss die große Ruhe.

Plötzlich schoss ein leuchtend gelber Blitz an Hannes' Nase vorbei. Es war Kiron, sein bester Freund. Kiron war ein flinker Lotsenfisch, der niemals stillstehen konnte. 'He, Hannes! Warum so träge?', rief Kiron und kreiste aufgeregt um den Kopf des Hais herum. 'Komm mit! Die Strömung ist heute perfekt für ein paar schnelle Runden um das Riff!'`;

// =============================================================================
// Female Gemini Voices to test
// =============================================================================

const VOICES = [
  'Achernar',
  'Aoede',
  'Kore',
  'Leda',
  'Sulafat',
  'Zephyr',
] as const;

// =============================================================================
// Style Prompts — the core of this experiment
// Each targets a different narration approach for children's books (4-9 years)
// =============================================================================

interface StyleVariant {
  id: string;
  label: string;
  prompt: string;
}

const STYLE_VARIANTS: StyleVariant[] = [
  {
    id: 'no-style',
    label: 'Baseline (no style prompt)',
    prompt: '',
  },
  {
    id: 'balanced-warm',
    label: 'Balanced & Warm — natural narrator with variety',
    prompt:
      'Narrate this children\'s story for ages 4 to 9. Use a warm, friendly tone with natural variation in pace and energy. Be dynamic but not exaggerated. Give dialogue its own character without overacting. Keep it engaging and lively, never monotone.',
  },
  {
    id: 'balanced-clear',
    label: 'Balanced & Clear — articulate, varied pacing',
    prompt:
      'Narrate this children\'s story for young listeners. Speak clearly and with good articulation. Vary your pace naturally — slow down for calm moments, pick up slightly for exciting ones. Keep a steady warmth throughout without being overly soft or overly dramatic.',
  },
  {
    id: 'storyteller-cozy',
    label: 'Cozy Storyteller — inviting, unhurried',
    prompt:
      'Read this children\'s story in a cozy, inviting storyteller voice. Take your time but keep it interesting. Use gentle variation in tone and rhythm. Make dialogue feel natural and distinct. The overall mood should feel like a comforting story time.',
  },
  {
    id: 'expressive-natural',
    label: 'Expressive & Natural — lively but grounded',
    prompt:
      'Narrate this children\'s story with natural expressiveness. Bring the scenes to life through varied intonation and rhythm. Use distinct but believable voices for dialogue. Be lively and engaging without going over the top. Sound like a skilled narrator, not a cartoon.',
  },
  {
    id: 'gentle-dynamic',
    label: 'Gentle & Dynamic — soft energy, flowing rhythm',
    prompt:
      'Read this children\'s story with gentle energy and a flowing rhythm. Keep your voice soft but never flat. Let the emotions of the story guide your pacing — quieter in calm passages, brighter in lively ones. Make it feel effortless and musical.',
  },
  {
    id: 'vivid-moderate',
    label: 'Vivid & Moderate — colorful narration, steady tempo',
    prompt:
      'Narrate this children\'s story vividly but at a moderate tempo. Paint pictures with your voice — emphasize colors, textures, and sounds in the text. Give each character a recognizable voice. Stay engaging and varied without rushing or shouting.',
  },
  {
    id: 'calm-engaging',
    label: 'Calm & Engaging — relaxed warmth, subtle variety',
    prompt:
      'Read this children\'s story in a calm, engaging manner. Your voice should be relaxed and warm, with subtle shifts in energy to match the story. Don\'t be flat — use natural rises and falls. Dialogue should feel conversational, not performed.',
  },
  {
    id: 'bright-balanced',
    label: 'Bright & Balanced — cheerful clarity, not hyper',
    prompt:
      'Narrate this children\'s story with bright, cheerful clarity. Sound happy and inviting, but stay grounded — no exaggerated excitement. Vary your delivery between narration and dialogue. Keep a pleasant energy that a child can listen to comfortably for a long time.',
  },
];

// =============================================================================
// Script Logic
// =============================================================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = 'gemini-2.5-flash-preview-tts';

interface GenerateResult {
  voice: string;
  style: string;
  success: boolean;
  bytes?: number;
  durationMs?: number;
  error?: string;
}

async function generateSnippet(
  voice: string,
  style: StyleVariant,
  outputDir: string
): Promise<GenerateResult> {
  const filename = `${voice.toLowerCase()}--${style.id}.mp3`;
  const outputPath = path.join(outputDir, filename);

  // Skip if file already exists
  if (fs.existsSync(outputPath)) {
    console.log(`   ⏭️  ${filename} (exists)`);
    return { voice, style: style.id, success: true };
  }

  // Build the text: style prompt + actual text (or just text for baseline)
  const textToSynthesize = style.prompt
    ? `${style.prompt}\n\n${TEST_TEXT}`
    : TEST_TEXT;

  const request = {
    text: textToSynthesize,
    provider: TTSProvider.GEMINI,
    voice: { id: voice },
    audio: { format: 'mp3' },
    providerOptions: {
      model: GEMINI_MODEL,
      // Note: for Gemini TTS, the style prompt is prepended to the text itself
      // (not a separate API parameter). The model interprets leading instructions.
    },
  };

  try {
    const startTime = Date.now();
    const response = await ttsService.synthesize(request);
    const durationMs = Date.now() - startTime;

    fs.writeFileSync(outputPath, response.audio);

    console.log(
      `   ✅ ${filename} — ${(response.audio.length / 1024).toFixed(0)} KB, ${durationMs}ms`
    );
    return { voice, style: style.id, success: true, bytes: response.audio.length, durationMs };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`   ❌ ${filename} — ${msg}`);
    return { voice, style: style.id, success: false, error: msg };
  }
}

async function main() {
  // 1. Load .env.local
  const { config: dotenvConfig } = await import('dotenv');
  dotenvConfig({ path: '.env.local' });

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('❌ GOOGLE_APPLICATION_CREDENTIALS not set');
    process.exit(1);
  }

  // 2. Dynamic import of tts-middleware
  const middleware = await import('@loonylabs/tts-middleware');
  ttsService = middleware.ttsService;
  TTSProvider = middleware.TTSProvider;

  console.log('='.repeat(65));
  console.log('  Kinderbuch Style Prompt Experiment (Gemini Flash TTS)');
  console.log('  Target: German children\'s books, ages 4-9, female voices');
  console.log('='.repeat(65));

  // 3. Parse filters
  const args = process.argv.slice(2);
  const voiceFilter = args.find(a => VOICES.includes(a as any));
  const styleFilter = args.find(a => STYLE_VARIANTS.some(s => s.id === a));

  const voices = voiceFilter ? [voiceFilter] : [...VOICES];
  const styles = styleFilter
    ? STYLE_VARIANTS.filter(s => s.id === styleFilter)
    : STYLE_VARIANTS;

  const totalCombinations = voices.length * styles.length;
  console.log(`\n  Voices: ${voices.join(', ')}`);
  console.log(`  Styles: ${styles.map(s => s.id).join(', ')}`);
  console.log(`  Combinations: ${totalCombinations}`);
  console.log(`  Model: ${GEMINI_MODEL}`);
  console.log('='.repeat(65));

  // 4. Create output directory
  const outputDir = path.join(__dirname, '../output/style-experiments');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 5. Generate all combinations
  const results: GenerateResult[] = [];

  for (const voice of voices) {
    console.log(`\n🎤 ${voice}`);
    console.log('-'.repeat(40));

    for (const style of styles) {
      const result = await generateSnippet(voice, style, outputDir);
      results.push(result);

      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }

  // 6. Summary
  const succeeded = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;

  console.log('\n' + '='.repeat(65));
  console.log(`  ✅ Success: ${succeeded} | ❌ Failed: ${failed}`);
  console.log(`  Output: ${outputDir}`);
  console.log('='.repeat(65));

  // 7. Write index file for easy reference
  const indexLines = [
    'Kinderbuch Style Prompt Experiment',
    `Generated: ${new Date().toISOString()}`,
    `Model: ${GEMINI_MODEL}`,
    `Language: German (de-DE)`,
    `Text: "Hannes der Hai" excerpt (~900 chars)`,
    '',
    '='.repeat(65),
    '',
    'STYLE PROMPTS:',
    '',
    ...STYLE_VARIANTS.map(s => `  [${s.id}] ${s.label}\n    "${s.prompt || '(none)'}"\n`),
    '='.repeat(65),
    '',
    'FILES:',
    '',
    ...results
      .filter(r => r.success)
      .map(r => {
        const sizeStr = r.bytes ? `${(r.bytes / 1024).toFixed(0)} KB` : 'exists';
        const timeStr = r.durationMs ? `${r.durationMs}ms` : '';
        return `  ${r.voice.toLowerCase()}--${r.style}.mp3  (${sizeStr} ${timeStr})`;
      }),
    '',
    ...(failed > 0
      ? [
          'FAILED:',
          '',
          ...results
            .filter(r => !r.success)
            .map(r => `  ${r.voice}--${r.style}: ${r.error}`),
        ]
      : []),
  ];

  const indexPath = path.join(outputDir, '_index.txt');
  fs.writeFileSync(indexPath, indexLines.join('\n'));
  console.log(`\nIndex written: ${indexPath}`);
}

main();
