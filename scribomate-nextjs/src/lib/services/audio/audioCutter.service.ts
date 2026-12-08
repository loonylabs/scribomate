/**
 * Audio Cutter Service
 *
 * Cuts audio segments using ffmpeg with support for time ranges and playback rate.
 * Used to extract individual segments from full-section voice audios.
 *
 * Temp file pattern follows whisperService.ts (write temp -> process -> cleanup).
 * ffmpeg must be in PATH (already required by Remotion and Whisper).
 *
 * @since Multi-Voice Full-Section Feature (fix/multi-voice-short-segments)
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { audioMergerService } from '@/lib/services/tts/audioMerger.service';
import { logger } from '@/lib/logging';

const execFileAsync = promisify(execFile);
const LOG_PREFIX = '[AudioCutter]';

// ============================================================================
// Types
// ============================================================================

export interface CutOptions {
  /** Input audio buffer (MP3) */
  inputBuffer: Buffer;
  /** Start time in seconds */
  startTime: number;
  /** End time in seconds */
  endTime: number;
  /** Padding in milliseconds to add at boundaries (default: 0) */
  paddingMs?: number;
  /** Playback rate (default: 1.0) */
  playbackRate?: number;
}

export interface CutResult {
  /** Output audio buffer (MP3) */
  buffer: Buffer;
  /** Effective duration in seconds (accounting for playback rate) */
  durationSeconds: number;
}

export interface CutAndMergeSegment extends CutOptions {
  /** Gap in milliseconds to insert after this segment (default: 0) */
  gapAfterMs?: number;
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Cut a segment from an audio buffer using ffmpeg.
 *
 * Algorithm:
 * 1. Write inputBuffer to temp file
 * 2. Calculate effective start/end with padding
 * 3. Build ffmpeg command with time range and optional atempo filter
 * 4. Read output buffer, delete temp files
 * 5. Return buffer and effective duration
 *
 * @param options - Cut parameters
 * @returns CutResult with audio buffer and duration
 * @throws Error if ffmpeg fails or input is invalid
 */
export async function cut(options: CutOptions): Promise<CutResult> {
  const {
    inputBuffer,
    startTime,
    endTime,
    paddingMs = 0,
    playbackRate = 1.0,
  } = options;

  if (startTime < 0) {
    throw new Error(`Invalid startTime: ${startTime} (must be >= 0)`);
  }
  if (endTime <= startTime) {
    throw new Error(`Invalid time range: startTime=${startTime} >= endTime=${endTime}`);
  }
  if (playbackRate <= 0) {
    throw new Error(`Invalid playbackRate: ${playbackRate} (must be > 0)`);
  }

  const paddingSeconds = paddingMs / 1000;
  const effectiveStart = Math.max(0, startTime - paddingSeconds);
  const effectiveEnd = endTime + paddingSeconds;

  const tempId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const inputPath = path.join(os.tmpdir(), `audio-cut-in-${tempId}.mp3`);
  const outputPath = path.join(os.tmpdir(), `audio-cut-out-${tempId}.mp3`);

  try {
    // Write input buffer to temp file
    fs.writeFileSync(inputPath, inputBuffer);

    // Build ffmpeg arguments
    const ffmpegArgs: string[] = [
      '-i', inputPath,
      '-ss', String(effectiveStart),
      '-to', String(effectiveEnd),
    ];

    // Apply atempo filter if playback rate is not 1.0
    // ffmpeg atempo filter supports range 0.5 to 100.0
    // For rates outside 0.5-2.0, chain multiple atempo filters
    if (playbackRate !== 1.0) {
      const atempoFilters = buildAtempoFilterChain(playbackRate);
      ffmpegArgs.push('-af', atempoFilters);
    }

    ffmpegArgs.push(
      '-f', 'mp3',
      '-y',
      outputPath,
    );

    logger.debug(`${LOG_PREFIX} Cutting audio`, {
      context: 'cut',
      metadata: {
        startTime: effectiveStart,
        endTime: effectiveEnd,
        playbackRate,
        paddingMs,
      },
    });

    await execFileAsync('ffmpeg', ffmpegArgs, { timeout: 30000 });

    // Read output file
    const outputBuffer = fs.readFileSync(outputPath);

    // Calculate effective duration (accounting for playback rate)
    const sourceDuration = effectiveEnd - effectiveStart;
    const durationSeconds = sourceDuration / playbackRate;

    return {
      buffer: outputBuffer,
      durationSeconds,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`${LOG_PREFIX} Cut failed`, {
      context: 'cut',
      metadata: { startTime, endTime, playbackRate, paddingMs },
      error: message,
    });
    throw new Error(`Audio cut failed: ${message}`);
  } finally {
    // Clean up temp files
    try { fs.unlinkSync(inputPath); } catch { /* non-critical */ }
    try { fs.unlinkSync(outputPath); } catch { /* non-critical */ }
  }
}

/**
 * Cut multiple segments and merge them into a single MP3.
 *
 * 1. Cut each segment using the cut() function
 * 2. Insert silence for gaps between segments
 * 3. Merge all buffers using audioMergerService
 *
 * @param segments - Array of cut options with optional gap after each
 * @param options - Optional output tags
 * @returns Merged audio buffer
 */
export async function cutAndMerge(
  segments: CutAndMergeSegment[],
  options?: { outputTags?: { title?: string; artist?: string } }
): Promise<Buffer> {
  if (segments.length === 0) {
    throw new Error('No segments provided for cutAndMerge');
  }

  logger.info(`${LOG_PREFIX} Cutting and merging ${segments.length} segments`, {
    context: 'cutAndMerge',
  });

  const buffers: Buffer[] = [];

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    // Cut the segment
    const cutResult = await cut({
      inputBuffer: segment.inputBuffer,
      startTime: segment.startTime,
      endTime: segment.endTime,
      paddingMs: segment.paddingMs,
      playbackRate: segment.playbackRate,
    });

    buffers.push(cutResult.buffer);

    // Insert silence gap after segment (except for the last one)
    if (segment.gapAfterMs && segment.gapAfterMs > 0 && i < segments.length - 1) {
      const silenceBuffer = audioMergerService.generateSilence(segment.gapAfterMs);
      if (silenceBuffer.length > 0) {
        buffers.push(silenceBuffer);
      }
    }
  }

  // Merge all buffers (cut segments + silence gaps)
  const mergeResult = audioMergerService.mergeBuffers(buffers, {
    stripId3Tags: true,
    skipValidation: true, // Our buffers come from ffmpeg, safe to skip
    outputTags: options?.outputTags,
  });

  logger.info(`${LOG_PREFIX} Cut and merge completed`, {
    context: 'cutAndMerge',
    metadata: {
      segmentCount: segments.length,
      totalBuffers: buffers.length,
      outputSize: mergeResult.totalSize,
    },
  });

  return mergeResult.buffer;
}

// ============================================================================
// Internal helpers
// ============================================================================

/**
 * Build an ffmpeg atempo filter chain for the given playback rate.
 *
 * The atempo filter supports values between 0.5 and 100.0.
 * For rates below 0.5, we chain multiple atempo filters.
 * Example: rate 0.25 -> "atempo=0.5,atempo=0.5"
 *
 * For rates above 2.0, ffmpeg atempo actually supports up to 100.0,
 * so a single filter suffices. We still chain for extreme values.
 */
function buildAtempoFilterChain(rate: number): string {
  const filters: string[] = [];

  let remaining = rate;

  if (remaining < 0.5) {
    // Chain multiple atempo filters for very slow rates
    while (remaining < 0.5) {
      filters.push('atempo=0.5');
      remaining /= 0.5;
    }
    filters.push(`atempo=${remaining}`);
  } else if (remaining > 100.0) {
    // Chain multiple atempo filters for extreme fast rates
    while (remaining > 100.0) {
      filters.push('atempo=100.0');
      remaining /= 100.0;
    }
    filters.push(`atempo=${remaining}`);
  } else {
    filters.push(`atempo=${remaining}`);
  }

  return filters.join(',');
}
