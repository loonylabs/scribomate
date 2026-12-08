import { useState, useCallback } from 'react';
import { pixelsToTime } from '../utils/timeUtils';

interface TrackContextMenuState {
  position: { x: number; y: number };
  insertTime: number;
}

/**
 * Hook for managing track-level context menu state.
 * Converts click position to timeline time and manages menu visibility.
 */
export function useTrackContextMenu(pixelsPerSecond: number) {
  const [contextMenu, setContextMenu] = useState<TrackContextMenuState | null>(null);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      // Clips call stopPropagation(), so if we reach here it's an empty area click
      e.preventDefault();
      e.stopPropagation();

      // Calculate time from click position relative to the track container
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const insertTime = Math.max(0, pixelsToTime(clickX, pixelsPerSecond));

      setContextMenu({
        position: { x: e.clientX, y: e.clientY },
        insertTime,
      });
    },
    [pixelsPerSecond]
  );

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  return { contextMenu, handleContextMenu, closeContextMenu };
}
