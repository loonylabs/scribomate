/**
 * Scene Component
 *
 * Renders a single scene with configurable animation effects and audio playback.
 * Supports multiple images per scene: switches images at frame boundaries
 * based on startFraction/endFraction timing.
 *
 * Animation support:
 * - Ken Burns (default): slow zoom + pan
 * - Static: no movement
 * - Zoom In/Out: dramatic zoom effects
 * - Pan directions: horizontal/vertical panning
 * - Fade In/Out: opacity transitions
 *
 * @see SceneImage.animation for per-image animation settings
 */

import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Video,
  OffthreadVideo,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
  getRemotionEnvironment,
} from 'remotion';
import type { StoryScene, SceneImage, SceneItem, SceneVideo } from '../../types';
import {
  calculateFullAnimationParams,
  calculateTimelineAnimationParams,
  calculateEmphasisDelta,
  mergeEmphasis,
  buildTransformString,
} from '../../utils/animationHelpers';
import { computeAudioSequenceFrames } from '../../utils/audioFrameUtils';
import { renderTransitionEffect } from '@/shared/utils/transitionEffects';

interface SceneProps {
  scene: StoryScene;
}

export const Scene: React.FC<SceneProps> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height, fps } = useVideoConfig();

  // Determine which item to show (Story 6 supports both image and video)
  const progress = frame / durationInFrames;

  // Single Source of Truth: items (Story 6), fallback to images (legacy)
  const items =
    scene.items ||
    (scene.images?.map((img) => ({ ...img, type: 'image' as const })) as SceneItem[]) ||
    [];

  let currentItem: SceneItem | null = null;
  let itemIndex = 0;

  if (items.length > 0) {
    const activeItem = items.find(
      (item) => progress >= item.startFraction && progress < item.endFraction
    );
    if (activeItem) {
      currentItem = activeItem;
      itemIndex = items.indexOf(activeItem);
    } else {
      // Fallback to last item if past all fractions
      currentItem = items[items.length - 1];
      itemIndex = items.length - 1;
    }
  }

  // Fallback for legacy scenes without items or images array
  const currentImageUrl =
    currentItem?.type === 'image' ? currentItem.url : scene.imageUrl;

  // Calculate local frame and duration for multi-item scenes
  let localFrame = frame;
  let localDuration = durationInFrames;
  let startFrame = 0;

  if (currentItem) {
    startFrame = Math.floor(currentItem.startFraction * durationInFrames);
    const endFrame = Math.floor(currentItem.endFraction * durationInFrames);
    localFrame = frame - startFrame;
    localDuration = endFrame - startFrame;
  }

  // Render Video if current item is a video OR if it's an image item with a video URL
  const isVideoUrl = currentItem?.url.toLowerCase().endsWith('.mp4') ||
                     currentItem?.url.toLowerCase().endsWith('.webm');

  if (currentItem?.type === 'video' || (currentItem?.type === 'image' && isVideoUrl)) {
    const video = currentItem as SceneVideo;
    
    // Safety check for duration
    const videoDurationSeconds = (video.trimEnd || 5) - (video.trimStart || 0);
    if (videoDurationSeconds <= 0 || !video.url) {
      // Fallback to scene imageUrl if video is invalid
      return (
        <AbsoluteFill style={{ backgroundColor: '#000' }}>
          <Img src={scene.imageUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          {renderSegmentedAudio(scene, fps)}
        </AbsoluteFill>
      );
    }

    // Calculate video transition effects
    let videoOpacity = 1;
    let videoClipPath: string | undefined;
    let videoFilter: string | undefined;
    let videoTransform: string | undefined;
    let videoOverlayColor: string | undefined;
    let videoOverlayOpacity: number | undefined;

    if (video.entryTransition && video.entryTransition.duration > 0) {
      const entryEffect = renderTransitionEffect(
        video.entryTransition.type, localFrame, localDuration, fps,
        video.entryTransition.duration, 'in'
      );
      videoOpacity *= entryEffect.opacity;
      if (entryEffect.clipPath) videoClipPath = entryEffect.clipPath;
      if (entryEffect.filter) videoFilter = entryEffect.filter;
      if (entryEffect.transform) videoTransform = entryEffect.transform;
      if (entryEffect.overlayColor) { videoOverlayColor = entryEffect.overlayColor; videoOverlayOpacity = entryEffect.overlayOpacity; }
    }

    if (video.exitTransition && video.exitTransition.duration > 0) {
      const exitEffect = renderTransitionEffect(
        video.exitTransition.type, localFrame, localDuration, fps,
        video.exitTransition.duration, 'out'
      );
      videoOpacity *= exitEffect.opacity;
      if (exitEffect.clipPath) videoClipPath = exitEffect.clipPath;
      if (exitEffect.filter) videoFilter = [videoFilter, exitEffect.filter].filter(Boolean).join(' ');
      if (exitEffect.transform) videoTransform = [videoTransform, exitEffect.transform].filter(Boolean).join(' ');
      if (exitEffect.overlayColor) { videoOverlayColor = exitEffect.overlayColor; videoOverlayOpacity = exitEffect.overlayOpacity; }
    }

    return (
      <AbsoluteFill style={{ backgroundColor: '#000' }}>
        <div
          style={{
            width,
            height,
            overflow: 'hidden',
            position: 'relative',
            opacity: videoOpacity,
            clipPath: videoClipPath,
            filter: videoFilter,
            transform: videoTransform,
          }}
        >
          <Sequence from={startFrame} durationInFrames={localDuration} layout="none">
            {getRemotionEnvironment().isRendering ? (
              <OffthreadVideo
                src={video.url}
                startFrom={Math.round((video.trimStart || 0) * fps)}
                endAt={Math.round((video.trimEnd || videoDurationSeconds || 5) * fps)}
                playbackRate={video.playbackRate || 1}
                volume={video.volume ?? 1}
                muted={video.muted ?? false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
            ) : (
              <Video
                src={video.url}
                startFrom={Math.round((video.trimStart || 0) * fps)}
                endAt={Math.round((video.trimEnd || videoDurationSeconds || 5) * fps)}
                playbackRate={video.playbackRate || 1}
                volume={video.volume ?? 1}
                muted={video.muted ?? false}
                crossOrigin="anonymous"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
            )}
          </Sequence>
        </div>
        {/* Transition color overlay (for fade-black, fade-white) */}
        {videoOverlayColor && videoOverlayOpacity !== undefined && videoOverlayOpacity > 0 && (
          <AbsoluteFill
            style={{
              backgroundColor: videoOverlayColor,
              opacity: videoOverlayOpacity,
              pointerEvents: 'none',
            }}
          />
        )}
        {renderSegmentedAudio(scene, fps)}
      </AbsoluteFill>
    );
  }

  // Image Animation Logic (Legacy & Story 5)
  const currentImage = currentItem?.type === 'image' ? (currentItem as SceneImage) : null;

  // Get animation settings (from SceneImage.animation or defaults)
  const animationType = currentImage?.animation?.type ?? 'ken-burns';
  const fadeIn = currentImage?.animation?.fadeIn;
  const fadeOut = currentImage?.animation?.fadeOut;
  const timelineAnimation = currentImage?.animation?.timeline;

  // Hash for pan direction variety (deterministic based on scene + item)
  const variationHash = (scene.id.charCodeAt(0) + itemIndex) % 4;

  // Calculate animation parameters
  // Use Timeline animation if available (Story 5), otherwise use legacy preset-based animation
  const baseParams = timelineAnimation
    ? calculateTimelineAnimationParams(localFrame, localDuration, fps, {
        startPosition: timelineAnimation.startPosition,
        endPosition: timelineAnimation.endPosition,
        startScale: timelineAnimation.startScale,
        endScale: timelineAnimation.endScale,
        preset: animationType, // Keep preset for reference
        easing: timelineAnimation.easing,
        fadeIn: timelineAnimation.fadeIn,
        fadeOut: timelineAnimation.fadeOut,
        entryTransition: timelineAnimation.entryTransition,
        exitTransition: timelineAnimation.exitTransition,
      }, width, height)
    : calculateFullAnimationParams(
        localFrame,
        localDuration,
        fps,
        animationType,
        variationHash,
        fadeIn,
        fadeOut
      );

  // Apply emphasis effect (overlay on camera motion)
  const emphasisData = currentImage?.animation?.emphasis;
  const emphasisDelta = emphasisData
    ? calculateEmphasisDelta(localFrame, localDuration, fps, emphasisData)
    : null;
  const animationParams = emphasisDelta ? mergeEmphasis(baseParams, emphasisDelta) : baseParams;
  const rotate = emphasisDelta ? (animationParams as ReturnType<typeof mergeEmphasis>).rotate : 0;

  const transformString = buildTransformString(animationParams, rotate);

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <div
        style={{
          width,
          height,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <Img
          src={currentImageUrl}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: transformString,
            transformOrigin: 'center center',
            opacity: animationParams.opacity,
            clipPath: animationParams.clipPath,
            filter: animationParams.filter,
          }}
        />
        {animationParams.overlayColor && (animationParams.overlayOpacity ?? 0) > 0 && (
          <div style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: animationParams.overlayColor,
            opacity: animationParams.overlayOpacity,
            pointerEvents: 'none' as const,
          }} />
        )}
      </div>
      {renderSegmentedAudio(scene, fps)}
    </AbsoluteFill>
  );
};

function renderSegmentedAudio(scene: StoryScene, fps: number) {
  // When audio is handled globally (unified timeline), skip per-scene audio
  if (!scene.audioUrl) {
    return null;
  }

  if (!scene.audioSegments || scene.audioSegments.length === 0) {
    return <Audio src={scene.audioUrl} />;
  }

  return scene.audioSegments.map((segment) => {
    const frames = computeAudioSequenceFrames({
      timelineStart: segment.timelineStart,
      sourceStart: segment.sourceStart,
      sourceEnd: segment.sourceEnd,
      playbackRate: segment.playbackRate,
      fps,
    });

    if (frames.audioEndAt <= frames.audioStartFrom) {
      return null;
    }

    return (
      <Sequence
        key={segment.id}
        from={frames.sequenceFrom}
        durationInFrames={frames.sequenceDuration}
        layout="none"
      >
        <Audio
          src={scene.audioUrl}
          startFrom={frames.audioStartFrom}
          endAt={frames.audioEndAt}
          playbackRate={segment.playbackRate}
        />
      </Sequence>
    );
  });
}
