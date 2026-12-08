'use client';

/**
 * AudioWaveform Component
 *
 * Canvas-based waveform visualization for audio.
 * Renders normalized peaks as a symmetric waveform.
 *
 * Story 3: TTS Track
 */

import React, { useRef, useEffect } from 'react';
import type { AudioWaveformProps } from '../TimelineEditor.types';

/**
 * Renders audio waveform using HTML Canvas.
 *
 * Features:
 * - High-DPI aware rendering (devicePixelRatio)
 * - Symmetric waveform (mirrors above/below center)
 * - Scales with pixelsPerSecond for zoom
 * - Customizable colors
 *
 * @example
 * ```tsx
 * <AudioWaveform
 *   waveformData={data}
 *   width={1000}
 *   height={40}
 *   pixelsPerSecond={50}
 * />
 * ```
 */
export function AudioWaveform({
  waveformData,
  width,
  height,
  pixelsPerSecond,
  color = 'rgb(139, 92, 246)', // accent-violet
  backgroundColor = 'transparent',
}: AudioWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !waveformData || waveformData.peaks.length === 0) {
      // Clear canvas if no data
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Handle high-DPI displays
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Clear canvas
    if (backgroundColor === 'transparent') {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, width, height);
    }

    // Calculate samples per pixel based on zoom
    // waveformData.peaks has ~1000 samples per second
    const samplesPerSecond = 1000;
    const samplesPerPixel = samplesPerSecond / pixelsPerSecond;

    const centerY = height / 2;
    const maxAmplitude = (height / 2) - 2; // 2px padding

    // Draw waveform
    ctx.fillStyle = color;

    for (let x = 0; x < width; x++) {
      const peakIndex = Math.floor(x * samplesPerPixel);

      if (peakIndex >= waveformData.peaks.length) break;

      // Average nearby peaks for smoothness at low zoom levels
      let peakSum = 0;
      let peakCount = 0;
      const endIndex = Math.min(
        peakIndex + Math.ceil(samplesPerPixel),
        waveformData.peaks.length
      );

      for (let i = peakIndex; i < endIndex; i++) {
        peakSum += waveformData.peaks[i];
        peakCount++;
      }

      const peak = peakCount > 0 ? peakSum / peakCount : 0;
      const barHeight = Math.max(1, peak * maxAmplitude);

      // Draw symmetric bar centered vertically
      ctx.fillRect(x, centerY - barHeight, 1, barHeight * 2);
    }
  }, [waveformData, width, height, pixelsPerSecond, color, backgroundColor]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width,
        height,
        display: 'block',
      }}
      className="pointer-events-none"
      aria-hidden="true"
    />
  );
}
