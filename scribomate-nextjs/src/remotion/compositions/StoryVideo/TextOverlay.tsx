/**
 * TextOverlay Remotion Component
 *
 * Renders a styled text overlay on the video frame with transition support.
 * Uses the shared transition system (renderTransitionEffect) for entry/exit effects.
 * Supports background-blur transition type via full-frame backdrop-filter
 * (frosted-glass effect behind the text, text itself stays sharp).
 *
 * @since Text Overlay Feature
 * @updated Entry/Exit Transition System
 */

import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { loadFont as loadLora } from '@remotion/google-fonts/Lora';
import { loadFont as loadRoboto } from '@remotion/google-fonts/Roboto';
import { loadFont as loadMontserrat } from '@remotion/google-fonts/Montserrat';
import { loadFont as loadPlayfairDisplay } from '@remotion/google-fonts/PlayfairDisplay';
import { loadFont as loadOswald } from '@remotion/google-fonts/Oswald';
import { loadFont as loadMerriweather } from '@remotion/google-fonts/Merriweather';
import { loadFont as loadOpenSans } from '@remotion/google-fonts/OpenSans';
import { renderTransitionEffect } from '@/shared/utils/transitionEffects';
import type { SceneTextOverlay } from '../../types';

// Load all supported fonts at module level — Remotion's delayRender ensures
// they're available before any frame renders. Only latin subset with
// weights 400+700 (normal + bold) to keep download small.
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
loadOswald('normal', { weights: ['400', '700'], subsets: ['latin'] }); // Oswald has no italic
loadMerriweather('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadMerriweather('italic', { weights: ['400', '700'], subsets: ['latin'] });
loadOpenSans('normal', { weights: ['400', '700'], subsets: ['latin'] });
loadOpenSans('italic', { weights: ['400', '700'], subsets: ['latin'] });

interface TextOverlayProps {
  overlay: SceneTextOverlay;
}

export const TextOverlay: React.FC<TextOverlayProps> = ({ overlay }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const durationInFrames = Math.round(overlay.duration * fps);

  const hasBackgroundBlurEntry = overlay.entryTransition?.type === 'background-blur';
  const hasBackgroundBlurExit = overlay.exitTransition?.type === 'background-blur';

  // --- Entry transition ---
  let entryOpacity = 1;
  let entryClipPath: string | undefined;
  let entryFilter: string | undefined;
  let entryTransform: string | undefined;
  let entryOverlayColor: string | undefined;
  let entryOverlayOpacity: number | undefined;

  if (overlay.entryTransition && overlay.entryTransition.type !== 'none') {
    const effect = renderTransitionEffect(
      overlay.entryTransition.type,
      frame,
      durationInFrames,
      fps,
      overlay.entryTransition.duration,
      'in'
    );
    if (hasBackgroundBlurEntry) {
      // background-blur: filter goes to full-frame backdrop div, text stays sharp
      entryFilter = effect.filter;
    } else {
      entryOpacity = effect.opacity;
      entryClipPath = effect.clipPath;
      entryFilter = effect.filter;
      entryTransform = effect.transform;
      entryOverlayColor = effect.overlayColor;
      entryOverlayOpacity = effect.overlayOpacity;
    }
  }

  // --- Exit transition ---
  let exitOpacity = 1;
  let exitClipPath: string | undefined;
  let exitFilter: string | undefined;
  let exitTransform: string | undefined;
  let exitOverlayColor: string | undefined;
  let exitOverlayOpacity: number | undefined;

  if (overlay.exitTransition && overlay.exitTransition.type !== 'none') {
    const effect = renderTransitionEffect(
      overlay.exitTransition.type,
      frame,
      durationInFrames,
      fps,
      overlay.exitTransition.duration,
      'out'
    );
    if (hasBackgroundBlurExit) {
      // background-blur: filter goes to full-frame backdrop div, text stays sharp
      exitFilter = effect.filter;
    } else {
      exitOpacity = effect.opacity;
      exitClipPath = effect.clipPath;
      exitFilter = effect.filter;
      exitTransform = effect.transform;
      exitOverlayColor = effect.overlayColor;
      exitOverlayOpacity = effect.overlayOpacity;
    }
  }

  // --- Separate background-blur filter from text filter ---
  // background-blur routes to full-frame backdropFilter div (frosted glass behind text)
  let backgroundBlurFilter: string | undefined;
  let textFilter: string | undefined;

  if (hasBackgroundBlurEntry || hasBackgroundBlurExit) {
    backgroundBlurFilter = entryFilter || exitFilter || undefined;
    textFilter = hasBackgroundBlurEntry ? exitFilter : entryFilter;
    if (hasBackgroundBlurEntry && hasBackgroundBlurExit) {
      textFilter = undefined;
    }
  } else {
    textFilter = entryFilter || exitFilter || undefined;
  }

  // --- Combine entry + exit for text ---
  const opacity = overlay.opacity * entryOpacity * exitOpacity;
  const clipPath = entryClipPath || exitClipPath || undefined;
  const extraTransform = entryTransform || exitTransform || '';

  // Overlay color (for fade-white): combine entry + exit
  const overlayColor = entryOverlayColor || exitOverlayColor;
  const overlayOpacity = entryOverlayOpacity ?? exitOverlayOpacity;

  const textShadow = overlay.textShadowEnabled
    ? `${overlay.textShadowOffsetX}px ${overlay.textShadowOffsetY}px ${overlay.textShadowBlur}px ${overlay.textShadowColor}`
    : 'none';

  const baseTransform = `translate(-50%, -50%) scale(${overlay.scale})${extraTransform ? ` ${extraTransform}` : ''}`;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {/* Full-frame background blur layer (frosted-glass effect behind text) */}
      {backgroundBlurFilter && (
        <AbsoluteFill
          style={{
            backdropFilter: backgroundBlurFilter,
            WebkitBackdropFilter: backgroundBlurFilter,
          }}
        />
      )}

      {/* Overlay color layer (for fade-white) */}
      {overlayColor && overlayOpacity !== undefined && overlayOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            left: `${overlay.positionX * 100}%`,
            top: `${overlay.positionY * 100}%`,
            transform: baseTransform,
            backgroundColor: overlayColor,
            opacity: overlayOpacity,
            maxWidth: '85%',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Text content */}
      <div
        style={{
          position: 'absolute',
          left: `${overlay.positionX * 100}%`,
          top: `${overlay.positionY * 100}%`,
          transform: baseTransform,
          opacity,
          clipPath,
          filter: textFilter,
          fontFamily: `"${overlay.fontFamily}", sans-serif`,
          fontSize: `${overlay.fontSize}px`,
          fontWeight: overlay.fontWeight,
          fontStyle: overlay.fontStyle,
          textAlign: overlay.textAlign,
          lineHeight: overlay.lineHeight,
          letterSpacing: `${overlay.letterSpacing}px`,
          color: overlay.textColor,
          backgroundColor: overlay.backgroundEnabled ? overlay.backgroundColor + 'B3' : 'transparent',
          padding: overlay.backgroundEnabled ? `${overlay.backgroundPadding}px` : undefined,
          borderRadius: overlay.backgroundEnabled ? `${overlay.backgroundBorderRadius}px` : undefined,
          textShadow,
          maxWidth: '85%',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        {overlay.text}
      </div>
    </AbsoluteFill>
  );
};
