/**
 * Teaser Video Render Service
 *
 * Renders a sub-range of the story video composition via Remotion's frameRange
 * parameter, then applies 1s fade-in / fade-out (video + audio) via ffmpeg.
 *
 * Two-pass approach:
 *  1. Remotion renderMedia with frameRange — produces raw MP4 containing only
 *     the requested frames (output starts at timestamp 0).
 *  2. ffmpeg — adds fade=t=in and fade=t=out on both video and audio streams.
 *
 * The Remotion bundle is shared with storyVideoRender.service.ts (module-level
 * cache via getBundleLocation export).
 */

import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { unlink } from 'fs/promises';
import { renderMedia, getCompositions } from '@remotion/renderer';
import { AI_DISCLOSURE_VIDEO_METADATA } from '@/lib/exports/aiDisclosure';
import { logger } from '@/lib/logging';
import ffmpegStatic from 'ffmpeg-static';
import { getBundleLocation } from './storyVideoRender.service';
import type { StoryScene, SceneSFX, SceneMusic, SceneOverlay, SceneTextOverlay, SectionAudioTrack, WatermarkConfig, KaraokeConfig } from '@/remotion/types';

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = ffmpegStatic ?? 'ffmpeg';

const FPS = 30;

// ============================================
// TYPES
// ============================================

export interface TeaserVideoRenderInput {
  jobId: string;
  scenes: StoryScene[];
  format: '16:9' | '9:16';
  /** Full video duration in frames — needed so Remotion composition resolves all timings correctly */
  totalDurationFrames: number;
  /** Teaser start time in the original video (seconds) */
  teaserStartSeconds: number;
  /** Teaser end time in the original video (seconds) */
  teaserEndSeconds: number;
  /** Fade-in duration in seconds. 0 = no fade-in (frame 1 is fully visible). */
  fadeInSeconds: number;
  /** Fade-out duration in seconds. 0 = no fade-out. */
  fadeOutSeconds: number;
  sfxTracks?: SceneSFX[];
  musicTracks?: SceneMusic[];
  overlayTracks?: SceneOverlay[];
  textOverlayTracks?: SceneTextOverlay[];
  sectionAudioTracks?: SectionAudioTrack[];
  watermark?: WatermarkConfig;
  karaokeConfig?: KaraokeConfig;
}

export interface TeaserVideoRenderOutput {
  /** Absolute path to the final faded MP4 on disk */
  outputPath: string;
  /** Rendered teaser duration in seconds */
  durationSeconds: number;
}

// ============================================
// RENDER
// ============================================

/**
 * Render a teaser clip via Remotion sub-range + ffmpeg fades.
 */
export async function renderTeaserVideo(input: TeaserVideoRenderInput): Promise<TeaserVideoRenderOutput> {
  const {
    jobId,
    scenes,
    format,
    totalDurationFrames,
    teaserStartSeconds,
    teaserEndSeconds,
    fadeInSeconds,
    fadeOutSeconds,
    sfxTracks,
    musicTracks,
    overlayTracks,
    textOverlayTracks,
    sectionAudioTracks,
    watermark,
    karaokeConfig,
  } = input;

  const startFrame = Math.round(teaserStartSeconds * FPS);
  // endFrame is inclusive in Remotion's frameRange
  const endFrame = Math.round(teaserEndSeconds * FPS) - 1;
  const renderedFrames = endFrame - startFrame + 1;
  const teaserDurationSeconds = renderedFrames / FPS;

  const compositionId = `StoryVideo-${format.replace(':', '-')}`;
  const rawPath = path.resolve(os.tmpdir(), `${jobId}-raw.mp4`);
  const fadedPath = path.resolve(os.tmpdir(), `${jobId}-teaser.mp4`);

  const inputProps = {
    scenes,
    sfxTracks,
    musicTracks,
    overlayTracks,
    textOverlayTracks,
    sectionAudioTracks,
    watermark,
    karaokeConfig,
  };

  logger.info('[TeaserVideoRender] Starting render', {
    context: 'renderTeaserVideo',
    metadata: {
      jobId,
      compositionId,
      startFrame,
      endFrame,
      teaserDurationSeconds,
      sceneCount: scenes.length,
    },
  });

  // Step 1: Remotion sub-range render
  const bundleLocation = await getBundleLocation();

  const compositions = await getCompositions(bundleLocation, { inputProps });
  const composition = compositions.find((c) => c.id === compositionId);

  if (!composition) {
    throw new Error(
      `Composition "${compositionId}" not found. Available: ${compositions.map((c) => c.id).join(', ')}`
    );
  }

  // Use the full video durationInFrames so all scene/track timings resolve correctly.
  // frameRange limits which frames are actually written to the output file.
  const compositionWithDuration = {
    ...composition,
    durationInFrames: totalDurationFrames,
  };

  await renderMedia({
    // Marks the file itself as AI-generated, alongside the visible notice in
    // the Export Studio. Realistic video is the riskier case for the AI Act.
    metadata: AI_DISCLOSURE_VIDEO_METADATA,
    composition: compositionWithDuration,
    serveUrl: bundleLocation,
    codec: 'h264',
    outputLocation: rawPath,
    inputProps,
    concurrency: 2,
    frameRange: [startFrame, endFrame],
  });

  const hasFades = fadeInSeconds > 0 || fadeOutSeconds > 0;

  logger.info('[TeaserVideoRender] Raw render complete', {
    context: 'renderTeaserVideo',
    metadata: { jobId, rawPath, teaserDurationSeconds, fadeInSeconds, fadeOutSeconds, hasFades },
  });

  if (hasFades) {
    // Step 2: ffmpeg fade-in / fade-out (video + audio) — only applied when at least one fade > 0
    const fadeOutStart = Math.max(0, teaserDurationSeconds - fadeOutSeconds);

    const vfParts: string[] = [];
    const afParts: string[] = [];
    if (fadeInSeconds > 0) {
      vfParts.push(`fade=t=in:st=0:d=${fadeInSeconds}`);
      afParts.push(`afade=t=in:st=0:d=${fadeInSeconds}`);
    }
    if (fadeOutSeconds > 0) {
      vfParts.push(`fade=t=out:st=${fadeOutStart}:d=${fadeOutSeconds}`);
      afParts.push(`afade=t=out:st=${fadeOutStart}:d=${fadeOutSeconds}`);
    }

    await execFileAsync(FFMPEG_BIN, [
      '-i', rawPath,
      '-vf', vfParts.join(','),
      '-af', afParts.join(','),
      '-c:v', 'libx264',
      '-c:a', 'aac',
      '-y',
      fadedPath,
    ]);

    await unlink(rawPath).catch(() => { /* non-critical */ });
  } else {
    // No fades — rename raw file to faded path to avoid unnecessary re-encode
    const { rename } = await import('fs/promises');
    await rename(rawPath, fadedPath);
  }

  logger.info('[TeaserVideoRender] Teaser render completed', {
    context: 'renderTeaserVideo',
    metadata: { jobId, fadedPath, teaserDurationSeconds },
  });

  return {
    outputPath: fadedPath,
    durationSeconds: teaserDurationSeconds,
  };
}
