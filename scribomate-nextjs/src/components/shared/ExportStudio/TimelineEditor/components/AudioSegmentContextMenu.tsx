'use client';

/**
 * AudioSegmentContextMenu Component
 *
 * Right-click context menu for audio segment operations.
 * Provides play, reset speed, and remove actions.
 *
 * Story 3 Fix: Audio segment context menu
 */

import React, { useEffect } from 'react';
import { Play, RotateCcw, Trash2, Scissors, Download } from 'lucide-react';
import { formatTime } from '../utils/timeUtils';
import { useContextMenuPosition } from '../hooks/useContextMenuPosition';

export interface AudioSegmentContextMenuProps {
  /** Position of the context menu */
  position: { x: number; y: number };
  /** Callback to close the menu */
  onClose: () => void;
  /** Callback when "Split here" is selected — moves playhead and splits at click position */
  onSplitHere?: () => void;
  /** Callback to play the segment */
  onPlay: () => void;
  /** Callback to reset speed to 1.0x */
  onResetSpeed: () => void;
  /** Callback to remove the segment */
  onRemove: () => void;
  /** Callback to download the segment as MP3 */
  onDownload?: () => void;
  /** Current playback speed */
  playbackRate: number;
  /** Segment source duration */
  sourceDuration: number;
  /** Time position where user clicked (for display) */
  clickTime?: number;
}

/**
 * Context menu for audio segment operations.
 * Positioned at mouse click location.
 */
export function AudioSegmentContextMenu({
  position,
  onClose,
  onSplitHere,
  onPlay,
  onResetSpeed,
  onRemove,
  onDownload,
  playbackRate,
  sourceDuration,
  clickTime,
}: AudioSegmentContextMenuProps) {
  const { menuRef, style: positionStyle } = useContextMenuPosition<HTMLDivElement>(position);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    // Capture phase so dnd-kit / other listeners can't stop the event before we see it
    // (e.g. a right-click on a second clip would otherwise leave the first menu open).
    // Small delay to avoid immediate close from the opening click.
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside, { capture: true });
      document.addEventListener('keydown', handleEscape, { capture: true });
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside, { capture: true });
      document.removeEventListener('keydown', handleEscape, { capture: true });
    };
  }, [onClose]);

  const isSpeedModified = playbackRate !== 1.0;

  return (
    <div
      ref={menuRef}
      className="bg-panel border border-border rounded-lg shadow-lg py-1 min-w-[200px]"
      style={positionStyle}
    >
      {/* Split here — moves playhead and splits at click position */}
      {onSplitHere && (
        <>
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
            onClick={() => {
              onSplitHere();
              onClose();
            }}
          >
            <Scissors className="w-4 h-4" />
            <span>Split here</span>
            {clickTime !== undefined && (
              <span className="text-xs text-text-muted ml-auto">{formatTime(clickTime, true)}</span>
            )}
          </button>
          <div className="border-t border-border my-1" />
        </>
      )}

      {/* Play Audio Segment - always enabled */}
      <button
        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
        onClick={() => {
          onPlay();
          onClose();
        }}
      >
        <Play className="w-4 h-4" />
        <span>Play Audio Segment</span>
        <span className="text-xs text-text-muted ml-auto">
          {formatTime(sourceDuration, sourceDuration < 1)}
        </span>
      </button>

      {/* Download Segment as MP3 */}
      {onDownload && (
        <button
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
          onClick={() => {
            onDownload();
            onClose();
          }}
        >
          <Download className="w-4 h-4" />
          <span>Download as MP3</span>
        </button>
      )}

      {/* Reset Speed to 1.0x */}
      <button
        className={`
          w-full flex items-center gap-2 px-3 py-2 text-sm text-left
          ${isSpeedModified
            ? 'text-text-primary hover:bg-highlight-hover'
            : 'text-text-muted cursor-not-allowed'
          }
          transition-colors
        `}
        onClick={() => {
          if (isSpeedModified) {
            onResetSpeed();
            onClose();
          }
        }}
        disabled={!isSpeedModified}
      >
        <RotateCcw className="w-4 h-4" />
        <span>Reset Speed to 1.0x</span>
        {isSpeedModified && (
          <span className="text-xs text-text-muted ml-auto">(currently {playbackRate.toFixed(2)}x)</span>
        )}
      </button>

      {/* Divider */}
      <div className="border-t border-border my-1" />

      {/* Remove Segment */}
      <button
        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-red-400 hover:bg-red-500/10 transition-colors"
        onClick={() => {
          onRemove();
          onClose();
        }}
      >
        <Trash2 className="w-4 h-4" />
        <span>Remove Segment</span>
      </button>
    </div>
  );
}
