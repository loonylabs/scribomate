'use client';

/**
 * ZoomControls Component
 *
 * Zoom slider and +/- buttons for the timeline.
 * Allows users to zoom in for detail or zoom out for overview.
 */

import React, { useCallback } from 'react';
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import type { ZoomControlsProps } from '../TimelineEditor.types';

/**
 * Zoom controls with slider and buttons.
 * Shows current zoom percentage.
 */
export function ZoomControls({
  zoom,
  minZoom,
  maxZoom,
  onZoomChange,
  compact = false,
  onFitToView,
}: ZoomControlsProps) {
  // Calculate percentage for display
  const zoomPercent = Math.round(zoom * 100);

  // Handle slider change
  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onZoomChange(parseFloat(e.target.value));
    },
    [onZoomChange]
  );

  // Zoom step handlers
  const handleZoomOut = useCallback(() => {
    onZoomChange(Math.max(minZoom, zoom / 1.5));
  }, [zoom, minZoom, onZoomChange]);

  const handleZoomIn = useCallback(() => {
    onZoomChange(Math.min(maxZoom, zoom * 1.5));
  }, [zoom, maxZoom, onZoomChange]);

  return (
    <div className={`flex items-center ${compact ? 'gap-1' : 'gap-2'}`}>
      {/* Zoom out button */}
      <IconButton
        variant="primary"
        size="sm"
        onClick={handleZoomOut}
        disabled={zoom <= minZoom}
        aria-label="Zoom out"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </IconButton>

      {/* Fit to view button */}
      {onFitToView && (
        <IconButton
          variant="primary"
          size="sm"
          onClick={onFitToView}
          aria-label="Fit to view"
          tooltip="Fit to view"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </IconButton>
      )}

      {/* Zoom slider - hidden in compact mode */}
      {!compact && (
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={minZoom}
            max={maxZoom}
            step={0.1}
            value={zoom}
            onChange={handleSliderChange}
            className="w-20 h-1 bg-border rounded-lg appearance-none cursor-pointer
                       [&::-webkit-slider-thumb]:appearance-none
                       [&::-webkit-slider-thumb]:w-3
                       [&::-webkit-slider-thumb]:h-3
                       [&::-webkit-slider-thumb]:bg-accent-violet
                       [&::-webkit-slider-thumb]:rounded-full
                       [&::-webkit-slider-thumb]:cursor-pointer"
            aria-label="Zoom level"
          />
        </div>
      )}

      {/* Zoom percentage */}
      <span className={`text-xs text-text-secondary ${compact ? 'w-8' : 'w-10'} text-right`}>
        {zoomPercent}%
      </span>

      {/* Zoom in button */}
      <IconButton
        variant="primary"
        size="sm"
        onClick={handleZoomIn}
        disabled={zoom >= maxZoom}
        aria-label="Zoom in"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </IconButton>
    </div>
  );
}
