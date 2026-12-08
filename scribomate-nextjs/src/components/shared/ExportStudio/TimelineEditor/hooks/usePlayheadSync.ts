/**
 * usePlayheadSync Hook
 *
 * Bidirectional sync between the Timeline state and the Remotion Player —
 * for OPERATIONS (seek, drag, play/pause). NOT for the per-frame playhead
 * animation, which the <Playhead> component now handles itself by polling
 * `player.getCurrentFrame()` via requestAnimationFrame and mutating its DOM
 * position directly. That separation avoids a React re-render every frame.
 *
 * Responsibilities:
 * - Seek the Remotion player when the user drags or clicks (`seekPlayer`)
 * - Mirror the player's play/pause state back into Timeline state
 * - Snapshot the player's frame on pause so `currentTime` is correct for
 *   downstream consumers (zoom-to-point, save state, ruler tooltips)
 * - Track drag state via `startDrag`/`endDrag` (the Playhead's RAF loop
 *   reads its own local drag flag; this hook only needs to pause the
 *   Player so the user can reposition without playback drifting)
 */

import { useEffect, useCallback, useRef } from 'react';
import type { PlayerRef } from '../TimelineEditor.types';

interface UsePlayheadSyncProps {
  /** Reference to the Remotion Player */
  playerRef: React.RefObject<PlayerRef | null>;
  /** Frames per second */
  fps: number;
  /**
   * Called with the player's current time when playback pauses.
   * Used to snapshot `currentTime` so downstream state reflects the actual
   * stop position (since we no longer sync on every `frameupdate`).
   */
  onTimeUpdate: (time: number) => void;
  /** Callback when play state changes */
  onPlayingChange: (playing: boolean) => void;
}

interface UsePlayheadSyncReturn {
  /** Seek the Remotion player to a specific time */
  seekPlayer: (time: number) => void;
  /** Call when starting to drag the playhead */
  startDrag: () => void;
  /** Call when ending playhead drag */
  endDrag: () => void;
}

export function usePlayheadSync({
  playerRef,
  fps,
  onTimeUpdate,
  onPlayingChange,
}: UsePlayheadSyncProps): UsePlayheadSyncReturn {
  // Track drag state to prevent feedback loops elsewhere
  const isDragging = useRef(false);

  /**
   * Seek the Remotion player to a specific time.
   * Called when user interacts with the timeline (drag, click ruler).
   */
  const seekPlayer = useCallback(
    (time: number) => {
      if (playerRef.current) {
        const frame = Math.round(time * fps);
        playerRef.current.seekTo(frame);
      }
    },
    [playerRef, fps]
  );

  /**
   * Subscribe to player play/pause events.
   * On pause, snapshot the current frame so consumers (zoom-to-point,
   * save state) see the actual stop position.
   *
   * NOTE: Remotion's addEventListener returns void — must use removeEventListener
   * with the SAME callback reference for cleanup, not a returned teardown fn.
   */
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const handlePause = () => {
      onPlayingChange(false);
      // Snapshot current frame so currentTime in state reflects pause position
      try {
        const frame = player.getCurrentFrame();
        onTimeUpdate(frame / fps);
      } catch {
        // getCurrentFrame may throw if player is not yet ready; ignore.
      }
    };

    const handlePlay = () => {
      onPlayingChange(true);
    };

    // Remotion's PlayerEmitter callbacks are typed per event; cast to our
    // simplified shape (which expects { detail: { frame: number } }) to
    // satisfy our local PlayerRef type. Pause/play actually deliver `undefined`
    // payload, but our handlers don't read e.detail so the cast is harmless.
    const pauseHandler = handlePause as unknown as (e: { detail: { frame: number } }) => void;
    const playHandler = handlePlay as unknown as (e: { detail: { frame: number } }) => void;

    player.addEventListener('pause', pauseHandler);
    player.addEventListener('play', playHandler);

    return () => {
      player.removeEventListener('pause', pauseHandler);
      player.removeEventListener('play', playHandler);
    };
  }, [playerRef, fps, onTimeUpdate, onPlayingChange]);

  /**
   * Start drag operation.
   * Pauses playback to allow precise positioning. `pause()` is idempotent,
   * so we don't need to gate on the current play state.
   */
  const startDrag = useCallback(() => {
    isDragging.current = true;
    playerRef.current?.pause();
  }, [playerRef]);

  /**
   * End drag operation.
   * Snapshots the player's current frame so React state (`currentTime`) reflects
   * the final drag position — this is the only seekTo equivalent during drag,
   * since we skip it on every mousemove to avoid re-render cascades.
   */
  const endDrag = useCallback(() => {
    isDragging.current = false;
    try {
      const frame = playerRef.current?.getCurrentFrame();
      if (frame !== undefined) {
        onTimeUpdate(frame / fps);
      }
    } catch {
      // Player not ready; currentTime state stays at pre-drag value (acceptable edge case)
    }
  }, [playerRef, fps, onTimeUpdate]);

  return {
    seekPlayer,
    startDrag,
    endDrag,
  };
}
