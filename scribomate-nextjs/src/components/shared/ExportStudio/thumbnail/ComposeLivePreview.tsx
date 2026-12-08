/**
 * ComposeLivePreview - Renders the live composed thumbnail canvas (image + overlay + text).
 *
 * Used by Stage in compose mode when a base image is selected. Pure preview —
 * all state lives upstream in the modal.
 */

'use client';

import React, { useEffect, useRef } from 'react';
import { getOverlayPreset, type OverlayPresetId } from '@/lib/config/thumbnail';
import type { ThumbnailTextConfig } from '@/types/series.types';
import {
  ASPECT_DIMENSIONS,
  renderComposeToCanvas,
  type ImageTransform,
} from './composeCanvas';
import { useImageElement } from '@/lib/hooks/media/useImageElement';

type AspectRatio = '16:9' | '1:1' | '9:16' | '3:4';

interface ComposeLivePreviewProps {
  imageUrl: string;
  aspectRatio: AspectRatio;
  imageTransform: ImageTransform;
  overlayPresetId: OverlayPresetId | null;
  overlayColor: string;
  overlayOpacity: number;
  textConfig: ThumbnailTextConfig;
  titleText: string;
  subtitleText: string;
}

export function ComposeLivePreview({
  imageUrl,
  aspectRatio,
  imageTransform,
  overlayPresetId,
  overlayColor,
  overlayOpacity,
  textConfig,
  titleText,
  subtitleText,
}: ComposeLivePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { image } = useImageElement(imageUrl);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dims = ASPECT_DIMENSIONS[aspectRatio] || ASPECT_DIMENSIONS['16:9'];
    // Scale up for the big preview but cap at 0.75 of full to balance crispness vs perf
    const scale = 0.75;
    canvas.width = dims.width * scale;
    canvas.height = dims.height * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const preset = overlayPresetId ? getOverlayPreset(overlayPresetId) : undefined;

    renderComposeToCanvas(ctx, {
      image,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      imageTransform,
      overlayPresetId,
      overlayColor,
      overlayOpacity,
      textConfig,
      titleText,
      subtitleText,
      textAlign: preset?.textAlign,
    });
  }, [
    image,
    aspectRatio,
    imageTransform,
    overlayPresetId,
    overlayColor,
    overlayOpacity,
    textConfig,
    titleText,
    subtitleText,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="max-w-full max-h-full object-contain"
      style={{ aspectRatio: aspectRatio.replace(':', '/') }}
    />
  );
}
