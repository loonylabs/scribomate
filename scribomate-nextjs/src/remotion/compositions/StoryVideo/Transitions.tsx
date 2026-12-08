/**
 * Transitions Component
 *
 * Renders transition overlays between clips.
 * Supports: fade-to-black, dip-to-white, crossfade (handled by TransitionSeries).
 *
 * @since Timeline Video Editor Feature v1.0 (Story 5)
 */

import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

/**
 * Transition type from TimelineEditor.
 */
export type TransitionType = 'none' | 'crossfade' | 'fade-to-black' | 'dip-to-white';

export interface TransitionData {
  fromClipId: string;
  toClipId: string;
  type: TransitionType;
  duration: number;
}

interface TransitionOverlayProps {
  /** Transition configuration */
  transition: TransitionData;
  /** Frame where the transition starts (relative to scene) */
  transitionStartFrame: number;
}

/**
 * Renders a transition overlay effect.
 * For crossfade, this returns null (handled by Remotion TransitionSeries).
 * For fade-to-black/dip-to-white, renders a color overlay with animated opacity.
 */
export const TransitionOverlay: React.FC<TransitionOverlayProps> = ({
  transition,
  transitionStartFrame,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const transitionFrames = Math.floor(transition.duration * fps);
  const transitionEndFrame = transitionStartFrame + transitionFrames;

  // Only render during transition period
  if (frame < transitionStartFrame || frame > transitionEndFrame) {
    return null;
  }

  const relativeFrame = frame - transitionStartFrame;
  const progress = relativeFrame / transitionFrames;

  switch (transition.type) {
    case 'fade-to-black': {
      // 0 → 0.5: fade to black, 0.5 → 1: fade from black
      const blackOpacity =
        progress < 0.5
          ? interpolate(progress, [0, 0.5], [0, 1], { extrapolateRight: 'clamp' })
          : interpolate(progress, [0.5, 1], [1, 0], { extrapolateLeft: 'clamp' });
      return (
        <AbsoluteFill
          style={{
            backgroundColor: 'black',
            opacity: blackOpacity,
          }}
        />
      );
    }

    case 'dip-to-white': {
      // 0 → 0.5: fade to white, 0.5 → 1: fade from white
      const whiteOpacity =
        progress < 0.5
          ? interpolate(progress, [0, 0.5], [0, 1], { extrapolateRight: 'clamp' })
          : interpolate(progress, [0.5, 1], [1, 0], { extrapolateLeft: 'clamp' });
      return (
        <AbsoluteFill
          style={{
            backgroundColor: 'white',
            opacity: whiteOpacity,
          }}
        />
      );
    }

    case 'crossfade':
    case 'none':
    default:
      // Crossfade is handled by Remotion TransitionSeries, no overlay needed
      return null;
  }
};

/**
 * Props for rendering multiple transitions across scenes.
 */
interface TransitionLayerProps {
  /** Array of transition configurations */
  transitions: Array<{
    data: TransitionData;
    startFrame: number;
  }>;
}

/**
 * Renders all transition overlays for a video composition.
 * Should be placed as the top-most layer in the composition.
 */
export const TransitionLayer: React.FC<TransitionLayerProps> = ({ transitions }) => {
  return (
    <>
      {transitions.map((t, index) => (
        <TransitionOverlay
          key={`transition-${index}-${t.data.fromClipId}-${t.data.toClipId}`}
          transition={t.data}
          transitionStartFrame={t.startFrame}
        />
      ))}
    </>
  );
};
