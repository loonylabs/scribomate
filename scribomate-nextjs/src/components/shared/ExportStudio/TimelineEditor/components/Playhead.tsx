'use client';

/**
 * Playhead Component
 *
 * Self-syncing playhead that polls the Remotion Player's frame at ~60fps
 * via requestAnimationFrame and writes its position straight to the DOM —
 * bypassing the React render cycle during playback for smooth animation
 * regardless of how many clips/tracks are mounted, AND independent of the
 * Player's own `frameupdate` event rate (which is capped at composition
 * fps, often only ~10/s on heavy compositions).
 *
 * - Initial position comes from `currentTime` prop (seek/load).
 * - During playback: RAF tick reads `player.getCurrentFrame()` → DOM `style.left`.
 * - During drag: local React state for tooltip + drag position; polling skips.
 * - On Player remount (e.g. asset reload on production): the next RAF tick
 *   automatically picks up the new `playerRef.current` — no listener to lose.
 */

import React, { useState, useCallback, useEffect, useRef, useLayoutEffect } from 'react';
import type { PlayheadProps } from '../TimelineEditor.types';
import { TIMELINE_CONSTANTS } from '../utils/constants';
import { timeToPixels, pixelsToTime, formatTime } from '../utils/timeUtils';

export function Playhead({
  currentTime,
  pixelsPerSecond,
  height,
  playerRef,
  fps,
  onDragStart,
  onDrag,
  onDragEnd,
}: PlayheadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [dragTime, setDragTime] = useState<number | null>(null);
  // Tooltip-only display time. Refreshed at 10 Hz while the user hovers
  // (without dragging) so the tooltip reflects the live player time during
  // playback — `currentTime` state itself is no longer per-frame accurate.
  const [tooltipDisplayTime, setTooltipDisplayTime] = useState(currentTime);
  const playheadRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Refs to bypass closure capture in the RAF tick
  const pixelsPerSecondRef = useRef(pixelsPerSecond);
  const isDraggingRef = useRef(false);
  // Tracks the latest player time as seen by the RAF tick.
  // Used to recompute the DOM position when the user zooms (pixelsPerSecond changes)
  // and as the source for the hover tooltip during playback.
  const lastPlayerTimeRef = useRef(currentTime);

  // Direct assignment so useLayoutEffect below always sees the current value.
  // (useEffect would update the ref only after paint — too late for the zoom useLayoutEffect.)
  pixelsPerSecondRef.current = pixelsPerSecond;
  // isDragging is state, not a prop → useEffect sync is fine here (stale window is harmless).
  useEffect(() => { isDraggingRef.current = isDragging; }, [isDragging]);

  // Helper: write position to DOM directly (no React render)
  const applyPosition = useCallback((time: number) => {
    if (!playheadRef.current) return;
    const pixels = timeToPixels(time, pixelsPerSecondRef.current);
    playheadRef.current.style.left = `${pixels}px`;
  }, []);

  // When `currentTime` prop changes (seek, click on ruler, pause snapshot),
  // update both the position and our last-known-time tracker.
  // useLayoutEffect prevents one-frame visual lag.
  useLayoutEffect(() => {
    if (isDraggingRef.current) return;
    lastPlayerTimeRef.current = currentTime;
    applyPosition(currentTime);
  }, [currentTime, applyPosition]);

  // When zoom (pixelsPerSecond) changes, recompute position based on last known time
  useLayoutEffect(() => {
    applyPosition(lastPlayerTimeRef.current);
  }, [pixelsPerSecond, applyPosition]);

  // Poll the Player for its current frame at the browser's animation rate (~60fps).
  //
  // Why polling instead of `frameupdate` events:
  //   The Remotion Player only emits `frameupdate` at the composition's fps
  //   (often ~10/s on localhost when the composition is heavy). That cap makes
  //   the playhead visibly jerky regardless of how cheap our DOM update is.
  //   `getCurrentFrame()` is synchronous and accurate, so polling via
  //   requestAnimationFrame gives us 60fps animation at near-zero cost.
  //
  // Why this also fixes the production "playhead frozen after replace" bug:
  //   We always read `playerRef.current` fresh inside the tick, so a Player
  //   unmount/remount (e.g. while a new asset loads) is automatically picked
  //   up on the next frame — no stale event listener to lose.
  useEffect(() => {
    let rafId: number | null = null;

    const tick = () => {
      const player = playerRef.current;
      if (player && !isDraggingRef.current) {
        try {
          const frame = player.getCurrentFrame();
          const time = frame / fps;
          if (time !== lastPlayerTimeRef.current) {
            lastPlayerTimeRef.current = time;
            applyPosition(time);
          }
        } catch {
          // Player not yet ready (composition still mounting). Try again next tick.
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [playerRef, fps, applyPosition]);

  // Refresh tooltip display time at 10 Hz while user hovers (no drag).
  // Only runs when the tooltip is actually visible — zero overhead otherwise.
  useEffect(() => {
    if (!showTooltip || isDragging) return;
    setTooltipDisplayTime(lastPlayerTimeRef.current);
    const id = setInterval(() => {
      setTooltipDisplayTime(lastPlayerTimeRef.current);
    }, 100);
    return () => clearInterval(id);
  }, [showTooltip, isDragging]);

  // Handle mouse down on playhead handle
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      setIsDragging(true);
      setShowTooltip(true);
      onDragStart();

      if (playheadRef.current) {
        containerRef.current = playheadRef.current.parentElement as HTMLDivElement;
      }
    },
    [onDragStart]
  );

  // Global mouse move and up handlers during drag
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const newTime = Math.max(0, pixelsToTime(x, pixelsPerSecond));

      // Keep ref in sync so zoom-during-drag and endDrag snapshot see correct time
      lastPlayerTimeRef.current = newTime;
      setDragTime(newTime);
      // Update DOM directly during drag for immediate feedback
      applyPosition(newTime);
      onDrag(newTime);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setShowTooltip(false);
      setDragTime(null);
      onDragEnd();
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, pixelsPerSecond, onDrag, onDragEnd, applyPosition]);

  // Initial position for first paint (before useLayoutEffect runs)
  const initialPosition = timeToPixels(currentTime, pixelsPerSecond);
  // Tooltip shows drag-time during drag, otherwise the live-refreshed player time
  const tooltipTime = dragTime ?? tooltipDisplayTime;

  return (
    <div
      ref={playheadRef}
      data-testid="playhead"
      className="absolute top-0 z-50 pointer-events-none"
      style={{
        left: `${initialPosition}px`,
        height: `${height}px`,
        width: '12px', // Explicit width for the container
      }}
    >
      {/* Playhead line - centered in container */}
      <div
        className="absolute left-1/2 top-0 bottom-0 -translate-x-1/2 bg-accent-mint shadow-[0_0_4px_rgba(0,255,200,0.5)]"
        style={{ width: `${Math.max(TIMELINE_CONSTANTS.PLAYHEAD_WIDTH, 3)}px` }}
      />

      {/* Draggable handle at top - more visible */}
      <div
        className={`
          absolute left-1/2 -translate-x-1/2 top-0
          w-4 h-5 rounded-b-md cursor-grab pointer-events-auto
          bg-accent-mint hover:bg-accent-mint/90
          border border-accent-mint/50
          shadow-md transition-all
          ${isDragging ? 'cursor-grabbing scale-110' : 'hover:scale-105'}
        `}
        onMouseDown={handleMouseDown}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => !isDragging && setShowTooltip(false)}
      >
        {/* Handle notch for visual affordance */}
        <div className="absolute inset-x-1 top-1.5 h-px bg-white/60" />
        <div className="absolute inset-x-1 top-2.5 h-px bg-white/60" />
      </div>

      {/* Time tooltip — positioned below the handle to stay within the overflow-y-hidden scroll container */}
      {showTooltip && (
        <div
          className={`
            absolute left-1/2 -translate-x-1/2 top-6
            px-2 py-0.5 rounded text-xs font-mono
            bg-panel border border-border shadow-lg
            text-text-primary whitespace-nowrap pointer-events-none
          `}
        >
          {formatTime(tooltipTime, true)}
        </div>
      )}
    </div>
  );
}
