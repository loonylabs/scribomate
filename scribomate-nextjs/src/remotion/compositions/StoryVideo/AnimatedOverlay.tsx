/**
 * AnimatedOverlay Component
 *
 * Renders an overlay image with optional animation support.
 * When animation data is present, applies frame-by-frame camera motion,
 * transitions, and emphasis effects using calculateOverlayAnimationParams.
 * Falls back to static rendering when no animation is configured.
 */

import React from 'react';
import { AbsoluteFill, Img, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SceneOverlay } from '../../types';
import { calculateOverlayAnimationParams } from '../../utils/animationHelpers';

interface AnimatedOverlayProps {
  overlay: SceneOverlay;
  durationInFrames: number;
}

export const AnimatedOverlay: React.FC<AnimatedOverlayProps> = ({ overlay, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Static rendering when no animation
  if (!overlay.animation) {
    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <Img
          src={overlay.url}
          style={{
            position: 'absolute',
            left: `${overlay.positionX * 100}%`,
            top: `${overlay.positionY * 100}%`,
            transform: `translate(-50%, -50%) scale(${overlay.scale})`,
            opacity: overlay.opacity,
            maxWidth: '100%',
            maxHeight: '100%',
            objectFit: 'contain',
          }}
        />
      </AbsoluteFill>
    );
  }

  // Animated rendering
  const result = calculateOverlayAnimationParams(
    frame,
    durationInFrames,
    fps,
    overlay.animation,
    overlay.positionX,
    overlay.positionY,
    overlay.scale,
    overlay.opacity
  );

  const transformParts = [
    'translate(-50%, -50%)',
    `scale(${result.scale})`,
  ];
  if (Math.abs(result.rotate) > 0.001) {
    transformParts.push(`rotate(${result.rotate}deg)`);
  }

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <Img
        src={overlay.url}
        style={{
          position: 'absolute',
          left: `${result.positionX * 100}%`,
          top: `${result.positionY * 100}%`,
          transform: transformParts.join(' '),
          opacity: result.opacity,
          maxWidth: '100%',
          maxHeight: '100%',
          objectFit: 'contain',
          clipPath: result.clipPath,
          filter: result.filter,
        }}
      />
      {/* Transition overlay color (for fade-white, fade-black effects) */}
      {result.overlayColor && result.overlayOpacity && result.overlayOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            left: `${result.positionX * 100}%`,
            top: `${result.positionY * 100}%`,
            transform: 'translate(-50%, -50%)',
            width: '100%',
            height: '100%',
            backgroundColor: result.overlayColor,
            opacity: result.overlayOpacity,
            pointerEvents: 'none',
          }}
        />
      )}
    </AbsoluteFill>
  );
};
