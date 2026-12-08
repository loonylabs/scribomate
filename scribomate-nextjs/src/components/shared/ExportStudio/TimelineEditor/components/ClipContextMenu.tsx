'use client';

/**
 * ClipContextMenu Component
 *
 * Right-click context menu for clip operations.
 * Provides split and remove actions.
 *
 * Story 2: Image Track clip context menu.
 */

import React, { useEffect } from 'react';
import { Scissors, Trash2, ArrowLeftToLine, ArrowRightToLine, Replace, RefreshCw, Lock } from 'lucide-react';
import { formatTime } from '../utils/timeUtils';
import { useContextMenuPosition } from '../hooks/useContextMenuPosition';
import type { ClipContextMenuProps } from '../TimelineEditor.types';

/**
 * Context menu for clip operations.
 * Positioned at mouse click location.
 */
export function ClipContextMenu({
  position,
  onClose,
  onSplitHere,
  onRemove,
  clickTime,
  onMoveToLeftNeighbour,
  onMoveToRightNeighbour,
  hasLeftNeighbour,
  hasRightNeighbour,
  onReplaceImage,
  onToggleImageMode,
  imageMode,
}: ClipContextMenuProps) {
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

  return (
    <div
      ref={menuRef}
      className="bg-panel border border-border rounded-lg shadow-lg py-1 min-w-[180px]"
      style={positionStyle}
    >
      {/* Split here — moves playhead to click position and splits */}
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

      {/* Move to Neighbour (only if callbacks provided — image clips only) */}
      {(onMoveToLeftNeighbour || onMoveToRightNeighbour) && (
        <>
          <div className="border-t border-border my-1" />

          {/* Move to Left Neighbour */}
          <button
            className={`
              w-full flex items-center gap-2 px-3 py-2 text-sm text-left
              ${hasLeftNeighbour
                ? 'text-text-primary hover:bg-highlight-hover'
                : 'text-text-muted cursor-not-allowed'
              }
              transition-colors
            `}
            onClick={() => {
              if (hasLeftNeighbour && onMoveToLeftNeighbour) {
                onMoveToLeftNeighbour();
                onClose();
              }
            }}
            disabled={!hasLeftNeighbour}
          >
            <ArrowLeftToLine className="w-4 h-4" />
            <span>Move to Left Neighbour</span>
          </button>

          {/* Move to Right Neighbour */}
          <button
            className={`
              w-full flex items-center gap-2 px-3 py-2 text-sm text-left
              ${hasRightNeighbour
                ? 'text-text-primary hover:bg-highlight-hover'
                : 'text-text-muted cursor-not-allowed'
              }
              transition-colors
            `}
            onClick={() => {
              if (hasRightNeighbour && onMoveToRightNeighbour) {
                onMoveToRightNeighbour();
                onClose();
              }
            }}
            disabled={!hasRightNeighbour}
          >
            <ArrowRightToLine className="w-4 h-4" />
            <span>Move to Right Neighbour</span>
          </button>
        </>
      )}

      {/* Replace Image + Toggle Live/Static (image clips only) */}
      {(onReplaceImage || onToggleImageMode) && (
        <>
          <div className="border-t border-border my-1" />
          {onReplaceImage && (
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
              onClick={() => {
                onReplaceImage();
                onClose();
              }}
            >
              <Replace className="w-4 h-4" />
              <span>Replace Image</span>
            </button>
          )}
          {onToggleImageMode && (
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
              onClick={() => {
                onToggleImageMode();
                onClose();
              }}
            >
              {imageMode === 'static' ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Follow active image</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Lock image</span>
                </>
              )}
            </button>
          )}
        </>
      )}

      {/* Divider */}
      <div className="border-t border-border my-1" />

      {/* Remove */}
      <button
        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-red-400 hover:bg-red-500/10 transition-colors"
        onClick={() => {
          onRemove();
          onClose();
        }}
      >
        <Trash2 className="w-4 h-4" />
        <span>Remove Clip</span>
      </button>
    </div>
  );
}
