/**
 * Audio Mastering Pipeline.
 *
 * Orchestrates the two-pass loudnorm mastering for an MP3 buffer:
 *
 *   1. Write input buffer to a temp file.
 *   2. Pass 1 — full filter chain (HighPass → LowPass? → Denoise → De-Esser →
 *      Compressor → loudnorm measure). Output is discarded; we only parse the
 *      pass-1 JSON measurement from stderr.
 *   3. Pass 2 — same filter chain, but loudnorm is replaced with the apply
 *      variant carrying `measured_*` values from pass 1. Output is the final
 *      mastered MP3.
 *   4. Read output buffer, parse pass-2 summary for OUTPUT loudness numbers,
 *      delete temp files.
 *
 * Public API: {@link masterAudio}.
 *
 * @since AM01 (Audio Mastering Foundation)
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, readFile, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import ffmpegStatic from 'ffmpeg-static';

import { AI_DISCLOSURE_FFMPEG_ARGS_MP3 } from '@/lib/exports/aiDisclosure';
import { MASTERING_PROFILES, type ProfileSettings } from './profiles.config';
import {
  buildHighPassFilter,
  buildLowPassFilter,
  buildDenoiseFilter,
  buildDeesserFilter,
  buildCompressorFilter,
  buildLoudnormApplyFilter,
  buildLoudnormMeasureFilter,
} from './ffmpeg-filters';
import { parseLoudnormPass1, parseLoudnormPass2, parseDurationSec } from './analyze';
import {
  MasteringError,
  type MasteringHints,
  type MasteringMeasurement,
  type MasteringProfile,
  type MasteringResult,
} from './types';
import { MASTERING_VERSION } from './version';
import { logger } from '@/lib/logging';

const execFileAsync = promisify(execFile);

const LOG_PREFIX = '[AudioMastering]';
// `ffmpeg-static` ships a platform-specific binary; bare `'ffmpeg'` is the local-
// dev fallback when the package can't resolve (e.g. unsupported platforms).
const FFMPEG_BIN = ffmpegStatic ?? 'ffmpeg';
const FFMPEG_TIMEOUT_MS = 60_000;
const MIN_INPUT_BYTES = 1024;

// Re-export so direct importers of `./pipeline` keep working unchanged.
export { MASTERING_VERSION };

/**
 * Master an MP3 buffer using a named profile.
 *
 * Buffer-in / buffer-out — temp files exist only inside this call and are
 * cleaned up via `try/finally` regardless of success.
 *
 * @throws {MasteringError} when input is too small, ffmpeg fails, or
 *         loudnorm output cannot be parsed.
 */
export async function masterAudio(
  buffer: Buffer,
  profile: MasteringProfile,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _hints?: MasteringHints,
): Promise<MasteringResult> {
  if (!Buffer.isBuffer(buffer) || buffer.length < MIN_INPUT_BYTES) {
    throw new MasteringError(
      `Input buffer too small (got ${Buffer.isBuffer(buffer) ? buffer.length : 'non-buffer'} bytes; minimum ${MIN_INPUT_BYTES})`,
    );
  }

  const settings = MASTERING_PROFILES[profile];
  if (!settings) {
    throw new MasteringError(`Unknown mastering profile: ${profile}`);
  }

  const sessionId = randomUUID();
  const inputPath = join(tmpdir(), `master-in-${sessionId}.mp3`);
  const measureOutPath = join(tmpdir(), `master-measure-${sessionId}.mp3`);
  const finalOutPath = join(tmpdir(), `master-out-${sessionId}.mp3`);

  try {
    await writeFile(inputPath, buffer);

    const pass1Stats = await runMeasurePass(inputPath, measureOutPath, settings);
    const pass2 = await runApplyPass(inputPath, finalOutPath, settings, pass1Stats);

    const outputBuffer = await readFile(finalOutPath);

    const measurement: MasteringMeasurement = {
      inputLufs: pass1Stats.inputI,
      outputLufs: pass2.stats.outputI,
      inputPeak: pass1Stats.inputTp,
      outputPeak: pass2.stats.outputTp,
      inputLra: pass1Stats.inputLra,
      outputLra: pass2.stats.outputLra,
      durationSec: pass2.durationSec ?? 0,
    };

    logger.debug(`${LOG_PREFIX} mastering completed`, {
      context: 'masterAudio',
      metadata: {
        profile,
        version: MASTERING_VERSION,
        inputLufs: measurement.inputLufs,
        outputLufs: measurement.outputLufs,
        durationSec: measurement.durationSec,
      },
    });

    return {
      buffer: outputBuffer,
      measurement,
      version: MASTERING_VERSION,
      profileUsed: profile,
    };
  } catch (err) {
    if (err instanceof MasteringError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`${LOG_PREFIX} mastering failed`, {
      context: 'masterAudio',
      metadata: { profile },
      error: msg,
    });
    throw new MasteringError(`Mastering failed for profile '${profile}': ${msg}`, err);
  } finally {
    await Promise.allSettled([
      unlink(inputPath),
      unlink(measureOutPath),
      unlink(finalOutPath),
    ]);
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────

/**
 * Builds the EQ + dynamics filter steps for both passes (everything before
 * the loudnorm step). Pass 1 and pass 2 must apply the IDENTICAL upstream
 * chain so loudnorm sees the same signal in both runs.
 *
 * Optional filters (LowPass, Denoise, De-Esser) are skipped when the profile
 * leaves them undefined / 0 — TTS profiles need none of them, while
 * `user-upload` enables the full chain.
 */
function buildPreLoudnormFilters(settings: ProfileSettings): string[] {
  const filters: string[] = [
    buildHighPassFilter(settings.highPassHz),
  ];
  if (settings.lowPassHz != null) {
    filters.push(buildLowPassFilter(settings.lowPassHz));
  }
  if (settings.denoiseNr != null && settings.denoiseNr > 0) {
    const nf = settings.denoiseNf ?? -25;
    filters.push(buildDenoiseFilter(settings.denoiseNr, nf));
  }
  if (settings.deEsserIntensity != null && settings.deEsserIntensity > 0) {
    filters.push(buildDeesserFilter(settings.deEsserIntensity));
  }
  filters.push(
    buildCompressorFilter({
      thresholdDb: settings.compressorThresholdDb,
      ratio: settings.compressorRatio,
      attackMs: settings.compressorAttackMs,
      releaseMs: settings.compressorReleaseMs,
      makeupDb: settings.compressorMakeupDb,
    }),
  );
  return filters;
}

/**
 * Builds the full filter chain string for a pass (pre-filters + loudnorm).
 *
 * Exposed so unit tests can assert on the full chain without spawning ffmpeg.
 */
export function buildFilterChain(
  settings: ProfileSettings,
  loudnormFilter: string,
): string {
  return [...buildPreLoudnormFilters(settings), loudnormFilter].join(',');
}

async function runMeasurePass(
  inputPath: string,
  outputPath: string,
  settings: ProfileSettings,
) {
  const filterChain = buildFilterChain(
    settings,
    buildLoudnormMeasureFilter({
      lufs: settings.loudnessTargetLufs,
      tp: settings.loudnessTruePeakDb,
      lra: settings.loudnessRangeLra,
    }),
  );

  const args = [
    '-y',
    '-hide_banner',
    '-nostdin',
    '-i',
    inputPath,
    '-af',
    filterChain,
    '-f',
    'null',
    process.platform === 'win32' ? 'NUL' : '/dev/null',
  ];

  // We don't actually use `outputPath` in pass 1 (output is discarded to
  // /dev/null). It's kept in the signature for symmetry / future use.
  void outputPath;

  const { stderr } = await runFfmpeg(args);
  return parseLoudnormPass1(stderr);
}

async function runApplyPass(
  inputPath: string,
  outputPath: string,
  settings: ProfileSettings,
  pass1Stats: ReturnType<typeof parseLoudnormPass1>,
) {
  const filterChain = buildFilterChain(
    settings,
    buildLoudnormApplyFilter({
      lufs: settings.loudnessTargetLufs,
      tp: settings.loudnessTruePeakDb,
      lra: settings.loudnessRangeLra,
      inputI: pass1Stats.inputI,
      inputTp: pass1Stats.inputTp,
      inputLra: pass1Stats.inputLra,
      inputThresh: pass1Stats.inputThresh,
      targetOffset: pass1Stats.targetOffset,
      linear: settings.loudnormLinear,
    }),
  );

  const args = [
    '-y',
    '-hide_banner',
    '-nostdin',
    '-i',
    inputPath,
    '-af',
    filterChain,
    '-ar',
    String(settings.outputSampleRateHz),
    '-b:a',
    `${settings.outputBitrateKbps}k`,
    '-write_xing', '0',
    // AI disclosure — must precede the output path so ffmpeg applies it there.
    ...AI_DISCLOSURE_FFMPEG_ARGS_MP3,
    '-f',
    'mp3',
    outputPath,
  ];

  const { stderr } = await runFfmpeg(args);
  const stats = parseLoudnormPass2(stderr);
  const durationSec = parseDurationSec(stderr);
  return { stats, durationSec };
}

interface FfmpegOutput {
  stdout: string;
  stderr: string;
}

async function runFfmpeg(args: string[]): Promise<FfmpegOutput> {
  try {
    const { stdout, stderr } = await execFileAsync(FFMPEG_BIN, args, {
      timeout: FFMPEG_TIMEOUT_MS,
      maxBuffer: 10 * 1024 * 1024, // 10 MB — loudnorm summaries are small but be generous
    });
    return { stdout: String(stdout ?? ''), stderr: String(stderr ?? '') };
  } catch (err) {
    // execFile rejects with the error object when ffmpeg exits non-zero or
    // times out. The stderr lives on the error.
    const stderr = (err as { stderr?: string | Buffer })?.stderr;
    const msg = err instanceof Error ? err.message : String(err);
    throw new MasteringError(
      `ffmpeg failed: ${msg}`,
      typeof stderr === 'string' || Buffer.isBuffer(stderr) ? String(stderr) : err,
    );
  }
}
