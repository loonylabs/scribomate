/**
 * Story Video Render Service
 *
 * Server-side video rendering via @remotion/renderer.
 * Bundles the Remotion composition once (cached), then renders to MP4.
 *
 * PARITY GUARANTEE:
 * - The client sends the exact `scenes` + `showSubtitles` that the Remotion Player uses.
 * - `totalDurationFrames` overrides the hardcoded default in Root.tsx so the rendered
 *   video has the same duration as the preview.
 * - The Webpack alias for `@/` is configured so that imports like
 *   `@/shared/types/tti.types` resolve correctly in the Remotion bundle.
 *
 * @since Story Video Export v1.0
 */

import path from 'path';
import os from 'os';
import { bundle } from '@remotion/bundler';
import { renderMedia, getCompositions } from '@remotion/renderer';
import { AI_DISCLOSURE_VIDEO_METADATA } from '@/lib/exports/aiDisclosure';
import type { Configuration } from 'webpack';
import { logger } from '@/lib/logging';
import type { StoryScene, SceneSFX, SceneMusic, SceneOverlay, SceneTextOverlay, WatermarkConfig, SectionAudioTrack } from '@/remotion/types';

// ============================================
// BUNDLE CACHE
// ============================================

/** Module-level cache — bundle() is expensive, run once per process lifecycle. */
let cachedBundleLocation: string | null = null;

export async function getBundleLocation(): Promise<string> {
  if (cachedBundleLocation) return cachedBundleLocation;

  // index.ts calls registerRoot() — required by renderMedia's headless Chromium
  const entryPoint = path.resolve(process.cwd(), 'src', 'remotion', 'index.ts');

  logger.info('[StoryVideoRender] Bundling Remotion composition (first render)...', {
    context: 'getBundleLocation',
    metadata: { entryPoint },
  });

  cachedBundleLocation = await bundle({
    entryPoint,
    webpackOverride: (config: Configuration) => {
      // Resolve @/ path alias — required by types.ts and animationHelpers.ts
      config.resolve = {
        ...config.resolve,
        alias: {
          ...((config.resolve?.alias as Record<string, string>) || {}),
          '@': path.resolve(process.cwd(), 'src'),
        },
      };
      return config;
    },
  });

  logger.info('[StoryVideoRender] Bundle completed', {
    context: 'getBundleLocation',
    metadata: { bundleLocation: cachedBundleLocation },
  });

  return cachedBundleLocation;
}

// ============================================
// RENDER
// ============================================

export interface StoryVideoRenderInput {
  jobId: string;
  scenes: StoryScene[];
  format: '16:9' | '9:16';
  /** Must match the value the client Player receives — overrides Root.tsx default of 300 */
  totalDurationFrames: number;
  /** Global SFX tracks (optional) */
  sfxTracks?: SceneSFX[];
  /** Global background music tracks (optional) */
  musicTracks?: SceneMusic[];
  /** Global overlay image tracks (optional) */
  overlayTracks?: SceneOverlay[];
  /** Global text overlay tracks (optional) */
  textOverlayTracks?: SceneTextOverlay[];
  /** Section audio tracks (optional) */
  sectionAudioTracks?: SectionAudioTrack[];
  /** Watermark config (optional) */
  watermark?: WatermarkConfig;
  /** Karaoke config (optional) */
  karaokeConfig?: import('@/remotion/types').KaraokeConfig;
}

export interface StoryVideoRenderOutput {
  /** Absolute path to the rendered MP4 on disk */
  outputPath: string;
  /** Duration in seconds (totalDurationFrames / 30) */
  durationSeconds: number;
}

/**
 * Render a story video to MP4 via Remotion server-side rendering.
 *
 * Flow:
 * 1. Bundle (cached after first call)
 * 2. getCompositions → find the correct format composition
 * 3. Override durationInFrames on the composition object
 * 4. renderMedia → MP4 on disk
 */
export async function renderStoryVideo(input: StoryVideoRenderInput): Promise<StoryVideoRenderOutput> {
  const { jobId, scenes, format, totalDurationFrames, sfxTracks, musicTracks, overlayTracks, textOverlayTracks, sectionAudioTracks, watermark, karaokeConfig } = input;

  const bundleLocation = await getBundleLocation();

  // Composition ID matches what Root.tsx registers: "StoryVideo-16-9" or "StoryVideo-9-16"
  const compositionId = `StoryVideo-${format.replace(':', '-')}`;
  const outputPath = path.resolve(os.tmpdir(), `${jobId}.mp4`);
  const inputProps = { scenes, sfxTracks, musicTracks, overlayTracks, textOverlayTracks, sectionAudioTracks, watermark, karaokeConfig };

  logger.info('[StoryVideoRender] Starting render', {
    context: 'renderStoryVideo',
    metadata: { jobId, compositionId, totalDurationFrames, sceneCount: scenes.length },
  });

  // Fetch available compositions from the bundle
  const compositions = await getCompositions(bundleLocation, { inputProps });
  const composition = compositions.find((c) => c.id === compositionId);

  if (!composition) {
    throw new Error(
      `Composition "${compositionId}" not found in bundle. Available: ${compositions.map((c) => c.id).join(', ')}`
    );
  }

  // Override durationInFrames — Root.tsx hardcodes 300, we need the actual value from the client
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
    outputLocation: outputPath,
    inputProps,
    concurrency: 2,
  });

  logger.info('[StoryVideoRender] Render completed', {
    context: 'renderStoryVideo',
    metadata: { jobId, outputPath, durationSeconds: totalDurationFrames / 30 },
  });

  return {
    outputPath,
    durationSeconds: totalDurationFrames / 30,
  };
}
