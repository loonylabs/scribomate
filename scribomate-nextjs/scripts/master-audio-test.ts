/**
 * ============================================================================
 * CLI: Audio Mastering — manual tuning helper
 * ============================================================================
 *
 * Runs the audio-mastering pipeline against a local MP3 file and writes the
 * mastered output next to the input. Used for the manual tuning loop after
 * AM01 ships (listen, tweak `profiles.config.ts`, re-run).
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx tsx scripts/master-audio-test.ts <input.mp3> [profile]
 *
 *     profile = tts-narration | tts-dialog | user-upload   (default: tts-narration)
 *
 *   Output: <input>_mastered.mp3 next to the input file.
 *
 * Example:
 *
 *   npx tsx scripts/master-audio-test.ts ./samples/section_42.mp3 tts-dialog
 *
 * ============================================================================
 */

import { readFile, writeFile } from 'fs/promises';
import path from 'path';

// `masterAudio` lives in pipeline.ts (server-only — fs/promises +
// child_process). The barrel intentionally doesn't re-export it to keep
// client bundles ffmpeg-free.
import { masterAudio } from '../src/lib/services/audio-mastering/pipeline';
import {
  isMasteringProfile,
  MASTERING_VERSION,
  type MasteringProfile,
} from '../src/lib/services/audio-mastering';

async function main() {
  const [, , inputPathArg, profileArg = 'tts-narration'] = process.argv;

  if (!inputPathArg) {
    console.error('Usage: tsx scripts/master-audio-test.ts <input.mp3> [profile]');
    console.error('  profile = tts-narration | tts-dialog | user-upload');
    process.exit(1);
  }

  if (!isMasteringProfile(profileArg)) {
    console.error(`Invalid profile: '${profileArg}'.`);
    console.error('Valid profiles: tts-narration, tts-dialog, user-upload');
    process.exit(1);
  }
  const profile: MasteringProfile = profileArg;

  const inputPath = path.resolve(inputPathArg);
  const buffer = await readFile(inputPath);
  console.log(
    `Mastering ${inputPath} (${(buffer.length / 1024).toFixed(1)} KB) ` +
      `with profile '${profile}', pipeline ${MASTERING_VERSION}`,
  );

  const t0 = Date.now();
  const result = await masterAudio(buffer, profile);
  const dt = ((Date.now() - t0) / 1000).toFixed(1);

  const outputPath = inputPath.replace(/\.mp3$/i, '_mastered.mp3');
  await writeFile(outputPath, result.buffer);

  const m = result.measurement;
  console.log(`✓ Done in ${dt}s → ${outputPath}`);
  console.log(
    `  LUFS: ${m.inputLufs.toFixed(1)} → ${m.outputLufs.toFixed(1)}`,
  );
  console.log(
    `  Peak: ${m.inputPeak.toFixed(1)} → ${m.outputPeak.toFixed(1)} dBTP`,
  );
  console.log(
    `  LRA:  ${m.inputLra.toFixed(1)} → ${m.outputLra.toFixed(1)} LU`,
  );
  console.log(`  Duration: ${m.durationSec.toFixed(2)} s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
