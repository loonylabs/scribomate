'use client';

/**
 * PlayerProgressBar — scrub bar for the current track.
 *
 * Shows: `[mm:ss current] ━━━●━━━━━━━━ [mm:ss total]`
 *
 * Drag/click on the bar to seek. The visible position is driven by the
 * engine's `currentTime`; while the user is actively dragging we display
 * the local drag position to avoid janky snap-back.
 */

import React, { useCallback, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface PlayerProgressBarProps {
  currentTime: number;
  duration: number;
  /** Called when the user releases the scrub thumb. */
  onSeek: (seconds: number) => void;
  className?: string;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlayerProgressBar({
  currentTime,
  duration,
  onSeek,
  className,
}: PlayerProgressBarProps) {
  const [dragValue, setDragValue] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isDragging = dragValue !== null;
  const displayTime = isDragging ? dragValue : currentTime;
  const safeDuration = duration > 0 ? duration : 0;

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setDragValue(Number(e.target.value));
  }, []);

  const handlePointerUp = useCallback(() => {
    if (dragValue !== null) {
      onSeek(dragValue);
      setDragValue(null);
    }
  }, [dragValue, onSeek]);

  const handleKeyUp = useCallback(() => {
    if (dragValue !== null) {
      onSeek(dragValue);
      setDragValue(null);
    }
  }, [dragValue, onSeek]);

  return (
    <div className={cn('w-full max-w-md mx-auto', className)}>
      <input
        ref={inputRef}
        type="range"
        min={0}
        max={safeDuration || 0}
        step={1}
        value={displayTime}
        onChange={handleChange}
        onPointerUp={handlePointerUp}
        onKeyUp={handleKeyUp}
        disabled={safeDuration <= 0}
        aria-label="Audio scrub bar"
        className={cn(
          'w-full h-1.5 rounded-full appearance-none cursor-pointer',
          'bg-highlight accent-text-primary',
          'disabled:opacity-30 disabled:cursor-not-allowed',
        )}
      />
      <div className="flex items-center justify-between text-xs text-text-muted mt-1.5 tabular-nums">
        <span>{formatTime(displayTime)}</span>
        <span>{formatTime(safeDuration)}</span>
      </div>
    </div>
  );
}
