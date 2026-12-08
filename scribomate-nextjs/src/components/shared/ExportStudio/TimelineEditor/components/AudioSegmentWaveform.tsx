'use client';

/**
 * AudioSegmentWaveform Component
 *
 * Canvas-based waveform visualization for a SINGLE audio segment.
 * Renders only the portion of the waveform corresponding to sourceStart→sourceEnd,
 * positioned at the segment's timeline position.
 *
 * Story 3 Fix: Makes audio segments look like actual slices of the waveform.
 */

import React, { useRef, useEffect } from 'react';
import type { WaveformData } from '../TimelineEditor.types';

export interface AudioSegmentWaveformProps {
  /** Waveform data for the full audio */
  waveformData: WaveformData | null;
  /** Segment source start time (seconds) */
  sourceStart: number;
  /** Segment source end time (seconds) */
  sourceEnd: number;
  /** Segment timeline start position (seconds) */
  timelineStart: number;
  /** Segment timeline end position (seconds) */
  timelineEnd: number;
  /** Height in pixels */
  height: number;
  /** Pixels per second for scaling */
  pixelsPerSecond: number;
  /** Waveform color (CSS color or design token variable) */
  color?: string;
  /** Clip volume (0..1, default 1) — scales the rendered waveform amplitude */
  volume?: number;
}

/**
 * Renders waveform for a single audio segment.
 *
 * Algorithm:
 * 1. Calculate source sample range from sourceStart→sourceEnd
 * 2. Calculate canvas width from timelineStart→timelineEnd (respects speed)
 * 3. Sample waveform data from source range
 * 4. Render onto canvas positioned at timelineStart
 *
 * @example
 * ```tsx
 * <AudioSegmentWaveform
 *   waveformData={data}
 *   sourceStart={1.5}
 *   sourceEnd={3.2}
 *   timelineStart={0}
 *   timelineEnd={1.7}
 *   height={40}
 *   pixelsPerSecond={50}
 * />
 * ```
 */
export function AudioSegmentWaveform({
  waveformData,
  sourceStart,
  sourceEnd,
  timelineStart,
  timelineEnd,
  height,
  pixelsPerSecond,
  color = 'rgb(139, 92, 246)', // accent-violet
  volume = 1,
}: AudioSegmentWaveformProps) {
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

    // Calculate canvas dimensions
    const timelineWidth = (timelineEnd - timelineStart) * pixelsPerSecond;
    const width = Math.max(1, timelineWidth);

    // Handle high-DPI displays
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Calculate source sample range
    // Use the actual sampleRate from waveformData (typically ~100 samples/second)
    const samplesPerSecond = waveformData.sampleRate || 100;
    const startSampleIndex = Math.floor(sourceStart * samplesPerSecond);
    const endSampleIndex = Math.min(
      Math.floor(sourceEnd * samplesPerSecond),
      waveformData.peaks.length
    );
    const sourceSampleCount = endSampleIndex - startSampleIndex;

    if (sourceSampleCount <= 0) return;

    const centerY = height / 2;
    // Clamp volume to [0,1] and scale the available amplitude.
    const volumeScale = Math.max(0, Math.min(1, volume));
    const maxAmplitude = ((height / 2) - 2) * volumeScale; // 2px padding

    // Draw waveform
    ctx.fillStyle = color;

    for (let x = 0; x < width; x++) {
      // Map canvas X to source sample index
      const progress = x / width;
      const sourceSampleIndex = startSampleIndex + Math.floor(progress * sourceSampleCount);

      if (sourceSampleIndex >= waveformData.peaks.length) break;

      // Average nearby peaks for smoothness
      const samplesPerPixel = sourceSampleCount / width;
      let peakSum = 0;
      let peakCount = 0;
      const endIndex = Math.min(
        sourceSampleIndex + Math.ceil(samplesPerPixel),
        endSampleIndex,
        waveformData.peaks.length
      );

      for (let i = sourceSampleIndex; i < endIndex; i++) {
        peakSum += waveformData.peaks[i];
        peakCount++;
      }

      const peak = peakCount > 0 ? peakSum / peakCount : 0;
      const barHeight = Math.max(1, peak * maxAmplitude);

      // Draw symmetric bar centered vertically
      ctx.fillRect(x, centerY - barHeight, 1, barHeight * 2);
    }
  }, [waveformData, sourceStart, sourceEnd, timelineStart, timelineEnd, height, pixelsPerSecond, color, volume]);

  // Calculate position and dimensions
  const left = timelineStart * pixelsPerSecond;
  const width = (timelineEnd - timelineStart) * pixelsPerSecond;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        left: `${left}px`,
        width: Math.max(1, width),
        height,
        display: 'block',
      }}
      className="pointer-events-none"
      aria-hidden="true"
    />
  );
}
