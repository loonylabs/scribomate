'use client';

/**
 * TrackContextMenu Component
 *
 * Right-click context menu for empty track areas.
 * Shows "Add" actions relevant to the track type.
 * Insert position is derived from the click position in the timeline.
 */

import React, { useEffect } from 'react';
import { Image, Film, Volume2, Music, Layers, Type, Navigation } from 'lucide-react';
import { formatTime } from '../utils/timeUtils';
import { useContextMenuPosition } from '../hooks/useContextMenuPosition';
import type { TrackType } from '../TimelineEditor.types';

/** Actions that can be triggered from the track context menu */
export type TrackContextAction =
  | 'add-image'
  | 'add-video'
  | 'add-sfx'
  | 'add-music'
  | 'add-overlay'
  | 'add-text';

interface MenuItem {
  action: TrackContextAction;
  label: string;
  icon: React.ReactNode;
}

/** Menu items available per track type */
const TRACK_MENU_ITEMS: Record<TrackType, MenuItem[]> = {
  images: [
    { action: 'add-image', label: 'Add Image', icon: <Image className="w-4 h-4" /> },
    { action: 'add-video', label: 'Add Video', icon: <Film className="w-4 h-4" /> },
  ],
  overlay: [
    { action: 'add-overlay', label: 'Add Overlay', icon: <Layers className="w-4 h-4" /> },
    { action: 'add-text', label: 'Add Text', icon: <Type className="w-4 h-4" /> },
  ],
  sfx: [
    { action: 'add-sfx', label: 'Add Sound Effect', icon: <Volume2 className="w-4 h-4" /> },
  ],
  music: [
    { action: 'add-music', label: 'Add Music', icon: <Music className="w-4 h-4" /> },
  ],
  tts: [],
};

export interface TrackContextMenuProps {
  /** Screen position of the context menu */
  position: { x: number; y: number };
  /** Track type determines which "Add" items are shown */
  trackType: TrackType;
  /** Time position in seconds derived from click location */
  insertTime: number;
  /** Callback to close the menu */
  onClose: () => void;
  /** Callback when an action is selected */
  onAction: (action: TrackContextAction, insertTime: number) => void;
  /** Callback to move playhead to click position */
  onMovePlayhead?: (time: number) => void;
}

export function TrackContextMenu({
  position,
  trackType,
  insertTime,
  onClose,
  onAction,
  onMovePlayhead,
}: TrackContextMenuProps) {
  const { menuRef, style: positionStyle } = useContextMenuPosition<HTMLDivElement>(position);
  const items = TRACK_MENU_ITEMS[trackType];

  // Close on click outside or Escape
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
      className="bg-panel border border-border rounded-lg shadow-lg py-1 min-w-[200px]"
      style={positionStyle}
    >
      {/* Move Playhead Here */}
      {onMovePlayhead && (
        <button
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
          onClick={() => {
            onMovePlayhead(insertTime);
            onClose();
          }}
        >
          <Navigation className="w-4 h-4" />
          <span>Move Playhead Here</span>
          <span className="text-xs text-text-muted ml-auto">{formatTime(insertTime, true)}</span>
        </button>
      )}

      {/* Add items for this track type */}
      {items.length > 0 && onMovePlayhead && (
        <div className="border-t border-border my-1" />
      )}

      {items.map((item) => (
        <button
          key={item.action}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-text-primary hover:bg-highlight-hover transition-colors"
          onClick={() => {
            onAction(item.action, insertTime);
            onClose();
          }}
        >
          {item.icon}
          <span>{item.label}</span>
          <span className="text-xs text-text-muted ml-auto">{formatTime(insertTime, true)}</span>
        </button>
      ))}
    </div>
  );
}
