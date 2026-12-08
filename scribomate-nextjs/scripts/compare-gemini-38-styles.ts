/**
 * ============================================================================
 * Style comparison for Gemini 3.8 single-voice narration (EU)
 * ============================================================================
 *
 * Listening aid for the narrator style prompts. For a few voices it renders the
 * voice-preview demo sentence (German) three ways, through the REAL production
 * path (`ttsWrapperService`: model, EU region, style normalisation — not a
 * stand-in):
 *
 *   neutral — no style. This IS the voice-picker preview file
 *             (output/previews-v2/de-DE-Gemini38-{Voice}.mp3): generated here once,
 *             skipped later by generate-voice-previews-v2.ts, so nothing is paid twice
 *   old     — the stored preset, unchanged ("Erzähle den folgenden Text als …:" — "narrate the following text as …:")
 *   new     — a short description of the delivery (proposal, see NEW_STYLE)
 *
 * Output (git-ignored, audio is never tracked):
 *   ./output/previews-v2/de-DE-Gemini38-{Voice}.mp3        (neutral)
 *   ./output/tts-style-compare/{Voice}--{old|new}.mp3
 *
 * USAGE
 *   cd scribomate-nextjs
 *   npx tsx scripts/compare-gemini-38-styles.ts --dry-run   # list files, no API call
 *   npx tsx scripts/compare-gemini-38-styles.ts             # all voices
 *   npx tsx scripts/compare-gemini-38-styles.ts Kore        # one voice
 *   npx tsx scripts/compare-gemini-38-styles.ts Kore --story  # ~50 s story, one voice
 *
 * Idempotent: existing files are skipped. Costs a few cents per run.
 * Needs GOOGLE_APPLICATION_CREDENTIALS / GOOGLE_CLOUD_PROJECT (.env.local) and
 * @loonylabs/tts-middleware >= 0.17.0.
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { DEMO_TEXT, PREVIEWS_SUBDIR, previewFilename } from './lib/voicePreviewShared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 2 female + 2 male (Zephyr: extra female). Gender follows GEMINI_VOICES, the old preset follows it.
const VOICES = ['Kore', 'Aoede', 'Zephyr', 'Charon', 'Puck'] as const;

// Same text for every variant → only the style differs. Default: the voice-preview
// demo sentence, so the neutral variant is the preview file itself.
// `--story`: a ~50 s read-aloud passage (plain narration, no tags) to judge a style over
// a realistic length; written to tts-style-compare/story/, never touches the previews.
const STORY_TEXT =
  'Am Rand des großen Waldes stand ein winziges Haus mit einem roten Dach. Darin wohnte Mia, ' +
  'die jeden Abend ihre Laterne anzündete und in den Garten ging, um den Sternen gute Nacht zu sagen. ' +
  'An diesem Abend aber war der Himmel dunkel. Keine Sterne, nicht ein einziger. ' +
  '„Wo seid ihr nur?“, flüsterte Mia. Da raschelte es im Busch, und ein kleiner Igel schob sich ins Licht. ' +
  '„Die Sterne sind müde“, sagte er leise. „Sie haben sich hinter den Wolken versteckt, ' +
  'weil niemand mehr zu ihnen hinaufschaut.“ Mia lächelte. Sie stellte die Laterne ins Gras, ' +
  'setzte sich neben den Igel und schaute nach oben. Und nach einer Weile, ganz langsam, ' +
  'blinzelte dort oben der erste Stern.';
const STORY = process.argv.includes('--story');
const TEXT = STORY ? STORY_TEXT : DEMO_TEXT.de;

// Proposal: the delivery only. No gender (not even in the noun: no "-in"): Google's guide
// says not to put age, gender or names in speech_metadata.style — the voice fixes them,
// and a style that contradicts the voice makes the model drift. The text is already
// "the following text", so that phrase goes too.
const NEW_STYLE =
  'Warm und lebendig, wie beim Vorlesen für Kinder: ruhiges Tempo, ' +
  'klare Betonung, die Stimmung der Szene hörbar mittragen.';

// Story mode only: ablation of the old preset. `old-neutral` = old without the gender word
// and without "den folgenden Text" ("the following text"); `new2` = warm/lively + the old preset's strong part
// (professional narrator voice, interpret every nuance), without the pace brake.
const OLD_NEUTRAL_STYLE =
  'Erzähle als kuratierte Kindergeschichten-Erzählstimme, jede Nuance der Geschichte perfekt interpretierend';
const NEW2_STYLE =
  'Warm und lebendig wie eine professionelle Kindergeschichten-Erzählstimme, jede Nuance der Szene perfekt interpretierend';

const targetFile = (voice: string, variant: string) =>
  STORY ? `tts-style-compare/story/${voice}--${variant}.mp3` : variant === 'neutral' ? `previews-v2/${previewFilename(voice, 'de')}` : `tts-style-compare/${voice}--${variant}.mp3`;

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const voiceArg = process.argv.slice(2).find((a) => (VOICES as readonly string[]).includes(a));
  const voices = voiceArg ? [voiceArg] : [...VOICES];

  const outDir = path.join(__dirname, '../output/tts-style-compare', STORY ? 'story' : '');
  const previewDir = path.join(__dirname, '../output', PREVIEWS_SUBDIR);
  const { config } = await import('dotenv');
  config({ path: '.env.local' });

  // `old` = the retired gender-specific children's-book default (de), matching the voice's
  // gender; kept in legacyNarratorPresets.ts. `new2` below became the real default.
  const { LEGACY_NARRATOR_PRESETS } = await import('../src/lib/voice/legacyNarratorPresets');
  const { GEMINI_VOICES } = await import('../src/lib/voice/constants');
  const legacyKids = (word: string) =>
    Object.entries(LEGACY_NARRATOR_PRESETS).find(
      ([text, e]) => e.bookType === 'childrens_book' && e.locale === 'de' && e.index === 0 && text.includes(word),
    )![0];
  const OLD_BY_GENDER = { female: legacyKids('weibliche'), male: legacyKids('männlicher') } as const;
  const variantsFor = (voice: string): Array<{ name: string; style?: string }> => {
    const gender = GEMINI_VOICES[voice as keyof typeof GEMINI_VOICES].gender as 'male' | 'female';
    const base = [{ name: 'neutral' }, { name: 'old', style: OLD_BY_GENDER[gender] }, { name: 'new', style: NEW_STYLE }];
    return STORY
      ? [...base, { name: 'old-neutral', style: OLD_NEUTRAL_STYLE }, { name: 'new2', style: NEW2_STYLE }]
      : base;
  };

  console.log(`Old preset (female): ${OLD_BY_GENDER.female}`);
  console.log(`Old preset (male):   ${OLD_BY_GENDER.male}`);
  console.log(`New style:  ${NEW_STYLE}`);
  console.log(`Output:     ${outDir}\n`);

  if (dryRun) {
    for (const v of voices) for (const { name } of variantsFor(v)) console.log(`  would write ${targetFile(v, name)}`);
    return;
  }

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new Error('GOOGLE_APPLICATION_CREDENTIALS not set');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(previewDir, { recursive: true });

  const { ttsWrapperService } = await import('../src/lib/services/tts/ttsWrapper.service');
  const { GEMINI_TTS_MODEL } = await import('../src/lib/voice/constants');

  for (const voice of voices) {
    for (const { name, style } of variantsFor(voice)) {
      const file = name === 'neutral' && !STORY ? path.join(previewDir, previewFilename(voice, 'de')) : path.join(outDir, `${voice}--${name}.mp3`);
      if (fs.existsSync(file)) {
        console.log(`  skip  ${path.basename(file)}`);
        continue;
      }
      const res = await ttsWrapperService.synthesize({
        text: TEXT,
        voice,
        modelName: GEMINI_TTS_MODEL,
        format: 'mp3',
        languageCode: 'de-DE',
        ...(style ? { geminiStylePrompt: style } : {}),
      });
      fs.writeFileSync(file, res.buffer);
      console.log(`  ok    ${path.basename(file)}  (${(res.audioDurationMs / 1000).toFixed(1)} s, ${res.characterCount} chars)`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
