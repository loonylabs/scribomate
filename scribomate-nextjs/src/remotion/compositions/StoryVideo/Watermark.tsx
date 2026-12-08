/**
 * Watermark Remotion Component
 *
 * Renders a watermark overlay (text or logo) on the video frame.
 * Supports position presets (corners) with fine-tune offsets.
 * Includes a subtle 0.5s fade-in/fade-out at boundaries.
 *
 * @since Watermark Feature
 */

import React from 'react';
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { loadFont as loadLora } from '@remotion/google-fonts/Lora';
import { loadFont as loadRoboto } from '@remotion/google-fonts/Roboto';
import { loadFont as loadMontserrat } from '@remotion/google-fonts/Montserrat';
import { loadFont as loadPlayfairDisplay } from '@remotion/google-fonts/PlayfairDisplay';
import { loadFont as loadOswald } from '@remotion/google-fonts/Oswald';
import { loadFont as loadMerriweather } from '@remotion/google-fonts/Merriweather';
import { loadFont as loadOpenSans } from '@remotion/google-fonts/OpenSans';
import type { WatermarkConfig, WatermarkPosition } from '../../types';

// Load all supported fonts (idempotent — safe even if TextOverlay loads them too)
loadInter('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadInter('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadLora('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadLora('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadRoboto('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadRoboto('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadMontserrat('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadMontserrat('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadPlayfairDisplay('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadPlayfairDisplay('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadOswald('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadMerriweather('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadMerriweather('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadOpenSans('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadOpenSans('italic', { weights: ['400', '700'], subsets: ['latin'] });

// ============================================================================
// Position Presets
// ============================================================================

const POSITION_PRESETS: Record<WatermarkPosition, { x: number; y: number }> = {
  'top-left':     { x: 0.08, y: 0.08 },
  'top-right':    { x: 0.92, y: 0.08 },
  'bottom-left':  { x: 0.08, y: 0.92 },
  'bottom-right': { x: 0.92, y: 0.92 },
};

const TRANSFORM_ORIGIN: Record<WatermarkPosition, string> = {
  'top-left':     'left top',
  'top-right':    'right top',
  'bottom-left':  'left bottom',
  'bottom-right': 'right bottom',
};

// Subtle fade duration in frames (0.5s at 30fps = 15 frames)
const FADE_FRAMES = 15;

// ============================================================================
// Component
// ============================================================================

interface WatermarkProps {
  config: WatermarkConfig;
}

export const Watermark: React.FC<WatermarkProps> = ({ config }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  if (!config.enabled) return null;

  // Calculate fade-in/fade-out opacity for smooth boundaries
  const fadeIn = interpolate(frame, [0, FADE_FRAMES], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(
    frame,
    [durationInFrames - FADE_FRAMES, durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  const fadeOpacity = Math.min(fadeIn, fadeOut);

  // Calculate position from preset + fine-tune offsets
  const preset = POSITION_PRESETS[config.position];
  const finalX = Math.max(0, Math.min(1, preset.x + config.offsetX));
  const finalY = Math.max(0, Math.min(1, preset.y + config.offsetY));
  const transformOrigin = TRANSFORM_ORIGIN[config.position];

  if (config.mode === 'logo' && config.logoSettings.dataUrl) {
    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <Img
          src={config.logoSettings.dataUrl}
          style={{
            position: 'absolute',
            left: `${finalX * 100}%`,
            top: `${finalY * 100}%`,
            transform: `translate(-50%, -50%) scale(${config.logoSettings.scale})`,
            transformOrigin,
            opacity: config.logoSettings.opacity * fadeOpacity,
            maxWidth: '20%',
            maxHeight: '15%',
            objectFit: 'contain',
          }}
        />
      </AbsoluteFill>
    );
  }

  if (config.mode === 'text' && config.textSettings.text) {
    const ts = config.textSettings;

    const textShadow = ts.textShadowEnabled
      ? `${ts.textShadowOffsetX}px ${ts.textShadowOffsetY}px ${ts.textShadowBlur}px ${ts.textShadowColor}`
      : 'none';

    return (
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <div
          style={{
            position: 'absolute',
            left: `${finalX * 100}%`,
            top: `${finalY * 100}%`,
            transform: `translate(-50%, -50%) scale(${ts.scale})`,
            transformOrigin,
            opacity: ts.opacity * fadeOpacity,
            fontFamily: `"${ts.fontFamily}", sans-serif`,
            fontSize: `${ts.fontSize}px`,
            fontWeight: ts.fontWeight,
            fontStyle: ts.fontStyle,
            textAlign: ts.textAlign,
            lineHeight: ts.lineHeight,
            letterSpacing: `${ts.letterSpacing}px`,
            color: ts.textColor,
            backgroundColor: ts.backgroundEnabled ? ts.backgroundColor + 'B3' : 'transparent',
            padding: ts.backgroundEnabled ? `${ts.backgroundPadding}px` : undefined,
            borderRadius: ts.backgroundEnabled ? `${ts.backgroundBorderRadius}px` : undefined,
            textShadow,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {ts.text}
        </div>
      </AbsoluteFill>
    );
  }

  return null;
};
