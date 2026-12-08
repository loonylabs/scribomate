/**
 * Loudnorm output parsing helpers.
 *
 * ffmpeg's `loudnorm` filter prints to STDERR. Two modes matter for us:
 *
 *   - Pass 1 (`print_format=json`) — emits a JSON block we feed into pass 2
 *     as `measured_*` filter parameters.
 *   - Pass 2 (`print_format=summary`) — emits a human-readable block; we
 *     parse the relevant lines to capture the OUTPUT measurement
 *     (post-mastering integrated loudness, true peak, LRA).
 *
 * @since AM01 (Audio Mastering Foundation)
 */

import { MasteringError } from './types';
import type { LoudnormPass1Stats, LoudnormPass2Stats } from './types';

/**
 * Extracts and parses the JSON block emitted by `loudnorm` in pass 1.
 *
 * ffmpeg writes the JSON between log lines on stderr, so we hunt for the
 * outermost `{ ... }`. Throws `MasteringError` if no parseable block is
 * present.
 */
export function parseLoudnormPass1(stderr: string): LoudnormPass1Stats {
  const start = stderr.indexOf('{');
  const end = stderr.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new MasteringError('loudnorm pass 1 output did not contain a JSON block');
  }
  const json = stderr.slice(start, end + 1);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json) as Record<string, unknown>;
  } catch (err) {
    throw new MasteringError('Failed to parse loudnorm pass 1 JSON', err);
  }

  return {
    inputI: numericField(parsed, 'input_i'),
    inputTp: numericField(parsed, 'input_tp'),
    inputLra: numericField(parsed, 'input_lra'),
    inputThresh: numericField(parsed, 'input_thresh'),
    targetOffset: numericField(parsed, 'target_offset'),
  };
}

/**
 * Extracts the OUTPUT measurement values from the pass-2 summary block.
 *
 * Summary lines look like:
 *   Output Integrated:   -16.0 LUFS
 *   Output True Peak:     -1.5 dBTP
 *   Output LRA:            8.4 LU
 *   Output Threshold:    -26.1 LUFS
 *
 * Tolerant of whitespace/decimal variations; throws if any of the four
 * fields cannot be parsed.
 */
export function parseLoudnormPass2(stderr: string): LoudnormPass2Stats {
  const outputI = matchNumber(stderr, /Output Integrated:\s*(-?\d+(?:\.\d+)?)/);
  const outputTp = matchNumber(stderr, /Output True Peak:\s*(-?\d+(?:\.\d+)?)/);
  const outputLra = matchNumber(stderr, /Output LRA:\s*(-?\d+(?:\.\d+)?)/);
  const outputThresh = matchNumber(stderr, /Output Threshold:\s*(-?\d+(?:\.\d+)?)/);
  if (outputI == null || outputTp == null || outputLra == null || outputThresh == null) {
    throw new MasteringError('loudnorm pass 2 summary did not contain expected Output fields');
  }
  return { outputI, outputTp, outputLra, outputThresh };
}

/**
 * Extracts the audio duration in seconds from the ffmpeg `Duration:` log line.
 * Returns `null` when no duration is present (rare; e.g. live streams).
 */
export function parseDurationSec(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = parseFloat(m[3]);
  return h * 3600 + min * 60 + sec;
}

function matchNumber(haystack: string, re: RegExp): number | null {
  const m = haystack.match(re);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) ? n : null;
}

function numericField(obj: Record<string, unknown>, key: string): number {
  const raw = obj[key];
  // ffmpeg emits these as strings inside the JSON.
  const n = typeof raw === 'string' ? parseFloat(raw) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(n)) {
    throw new MasteringError(`loudnorm pass 1 JSON missing/invalid field: ${key}`);
  }
  return n;
}
