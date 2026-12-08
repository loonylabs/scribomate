/**
 * StoryVideo Composition
 *
 * Main composition that sequences all scenes with crossfade transitions.
 * Uses @remotion/transitions for smooth crossfades between scenes.
 */

import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  useVideoConfig,
  useCurrentFrame,
  Audio,
} from 'remotion';
import {
  TransitionSeries,
  linearTiming,
} from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { Scene } from './Scene';
import { TextOverlay } from './TextOverlay';
import { AnimatedOverlay } from './AnimatedOverlay';
import { Watermark } from './Watermark';
import { KaraokeSubtitles } from './KaraokeSubtitles';
import type { StoryVideoProps, StoryScene } from '../../types';
import { FPS, TRANSITION_DURATION_FRAMES } from '../../types';
import { computeSimpleAudioSequenceFrames, computeAudioSequenceFrames } from '../../utils/audioFrameUtils';
import { computeClipGain } from '@/shared/utils/audioFade';

/**
 * Audio clip with linear fade in/out envelope.
 *
 * Computes the per-frame gain via `useCurrentFrame()` and passes it as a
 * plain number to `<Audio volume={...} />`. This form works both in the
 * `@remotion/player` browser preview AND in server-side rendering, whereas
 * `volume={(f) => ...}` is mainly honored by the server renderer and is
 * unreliable in the Player.
 */
interface FadedAudioProps {
  src: string;
  /** Effective wall-clock duration of the clip (seconds) */
  effectiveDuration: number;
  /** Peak volume (0..1) */
  baseVolume: number;
  fadeIn?: { duration: number };
  fadeOut?: { duration: number };
  playbackRate?: number;
  startFrom?: number;
  endAt?: number;
}

const FadedAudio: React.FC<FadedAudioProps> = ({
  src,
  effectiveDuration,
  baseVolume,
  fadeIn,
  fadeOut,
  playbackRate,
  startFrom,
  endAt,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const gain = computeClipGain(frame / fps, {
    duration: effectiveDuration,
    volume: baseVolume,
    fadeIn,
    fadeOut,
  });
  return (
    <Audio
      src={src}
      volume={gain}
      playbackRate={playbackRate}
      startFrom={startFrom}
      endAt={endAt}
    />
  );
};

/**
 * Calculate total duration in frames for all scenes including transitions.
 */
export function calculateTotalDuration(scenes: StoryScene[]): number {
  if (scenes.length === 0) return 1;
  const totalSceneFrames = scenes.reduce(
    (sum, s) => sum + Math.round(s.durationInSeconds * FPS),
    0
  );
  // Transitions overlap, so subtract overlap for each transition
  const transitionOverlap = Math.max(0, scenes.length - 1) * TRANSITION_DURATION_FRAMES;
  return Math.max(1, totalSceneFrames - transitionOverlap);
}

export const StoryVideo: React.FC<StoryVideoProps> = ({ scenes, sfxTracks, musicTracks, overlayTracks, textOverlayTracks, sectionAudioTracks, watermark, karaokeConfig }) => {
  const { fps } = useVideoConfig();

  if (scenes.length === 0) {
    return (
      <AbsoluteFill style={{ backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }}>
        <p style={{ color: '#fff', fontSize: 24 }}>No scenes available</p>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <TransitionSeries>
        {scenes.map((scene, index) => {
          const durationInFrames = Math.round(scene.durationInSeconds * fps);

          return (
            <React.Fragment key={scene.id}>
              <TransitionSeries.Sequence durationInFrames={durationInFrames}>
                <Scene scene={scene} />
              </TransitionSeries.Sequence>
              {index < scenes.length - 1 && (
                <TransitionSeries.Transition
                  presentation={fade()}
                  timing={linearTiming({ durationInFrames: TRANSITION_DURATION_FRAMES })}
                />
              )}
            </React.Fragment>
          );
        })}
      </TransitionSeries>

      {/* Global SFX Tracks - render outside of TransitionSeries */}
      {sfxTracks?.map((sfx, index) => {
        const frames = computeSimpleAudioSequenceFrames({
          timelineStart: sfx.startTime,
          duration: sfx.duration,
          fps,
        });

        return (
          <Sequence
            key={`sfx-${index}`}
            from={frames.sequenceFrom}
            durationInFrames={frames.sequenceDuration}
          >
            <FadedAudio
              src={sfx.url}
              effectiveDuration={sfx.duration}
              baseVolume={sfx.volume}
              fadeIn={sfx.fadeIn}
              fadeOut={sfx.fadeOut}
              playbackRate={sfx.playbackRate}
              startFrom={Math.round((sfx.sourceOffset ?? 0) * fps)}
            />
          </Sequence>
        );
      })}

      {/* Global Music Tracks - render outside of TransitionSeries */}
      {musicTracks?.map((music, index) => {
        const frames = computeSimpleAudioSequenceFrames({
          timelineStart: music.startTime,
          duration: music.duration,
          fps,
        });

        return (
          <Sequence
            key={`music-${index}`}
            from={frames.sequenceFrom}
            durationInFrames={frames.sequenceDuration}
          >
            <FadedAudio
              src={music.url}
              effectiveDuration={music.duration}
              baseVolume={music.volume}
              fadeIn={music.fadeIn}
              fadeOut={music.fadeOut}
              playbackRate={music.playbackRate}
              startFrom={Math.round((music.sourceOffset ?? 0) * fps)}
            />
          </Sequence>
        );
      })}

      {/* Section Audio Tracks - rendered globally with absolute timeline positions */}
      {sectionAudioTracks?.map((track) =>
        track.segments.map((segment) => {
          const frames = computeAudioSequenceFrames({
            timelineStart: segment.timelineStart,
            sourceStart: segment.sourceStart,
            sourceEnd: segment.sourceEnd,
            playbackRate: segment.playbackRate,
            fps,
          });

          if (frames.audioEndAt <= frames.audioStartFrom) return null;

          return (
            <Sequence
              key={segment.id}
              from={frames.sequenceFrom}
              durationInFrames={frames.sequenceDuration}
              layout="none"
            >
              <FadedAudio
                src={track.audioUrl}
                effectiveDuration={segment.timelineEnd - segment.timelineStart}
                baseVolume={segment.volume ?? 1}
                fadeIn={segment.fadeIn}
                fadeOut={segment.fadeOut}
                playbackRate={segment.playbackRate}
                startFrom={frames.audioStartFrom}
                endAt={frames.audioEndAt}
              />
            </Sequence>
          );
        })
      )}

      {/* Global Overlay Tracks - render on top of everything (except subtitles) */}
      {overlayTracks?.map((overlay, index) => {
        const frames = computeSimpleAudioSequenceFrames({
          timelineStart: overlay.startTime,
          duration: overlay.duration,
          fps,
        });

        return (
          <Sequence
            key={`overlay-${index}`}
            from={frames.sequenceFrom}
            durationInFrames={frames.sequenceDuration}
          >
            <AnimatedOverlay overlay={overlay} durationInFrames={frames.sequenceDuration} />
          </Sequence>
        );
      })}

      {/* Global Text Overlay Tracks - render on top of image overlays */}
      {textOverlayTracks?.map((textOverlay, index) => {
        const frames = computeSimpleAudioSequenceFrames({
          timelineStart: textOverlay.startTime,
          duration: textOverlay.duration,
          fps,
        });

        return (
          <Sequence
            key={`text-overlay-${index}`}
            from={frames.sequenceFrom}
            durationInFrames={frames.sequenceDuration}
          >
            <TextOverlay overlay={textOverlay} />
          </Sequence>
        );
      })}

      {/* Global Karaoke Subtitles - render on top of text overlays */}
      {karaokeConfig?.enabled && karaokeConfig.sectionTimestamps && (
        <KaraokeSubtitles config={karaokeConfig} scenes={scenes} />
      )}

      {/* Global Watermark - render on top of everything (with start/end offset) */}
      {watermark?.enabled && (() => {
        const totalFrames = scenes.reduce(
          (sum, s) => sum + Math.round(s.durationInSeconds * fps),
          0
        );
        const startFrame = Math.round(watermark.startOffsetSeconds * fps);
        const endFrame = Math.round(watermark.endOffsetSeconds * fps);
        const wmDuration = Math.max(1, totalFrames - startFrame - endFrame);

        return (
          <Sequence
            from={startFrame}
            durationInFrames={wmDuration}
          >
            <Watermark config={watermark} />
          </Sequence>
        );
      })()}
    </AbsoluteFill>
  );
};
