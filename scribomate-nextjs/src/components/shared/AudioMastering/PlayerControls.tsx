/**
 * Standard transport controls for the A/B compare player:
 * play/pause toggle, seek slider, and `mm:ss / mm:ss` time display.
 *
 * Stateless — receives `playing`, `currentTime`, `duration` and exposes
 * `onTogglePlay` + `onSeek` callbacks. The parent owns the Web Audio
 * graph; this component only reflects + emits.
 *
 * @since AM04 (A/B Compare Player)
 */

'use client';

import { useTranslation } from 'react-i18next';
import { Pause, Play } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';

export interface PlayerControlsProps {
  playing: boolean;
  /** Current playback offset in seconds. */
  currentTime: number;
  /** Total duration in seconds. */
  duration: number;
  onTogglePlay: () => void;
  onSeek: (offsetSec: number) => void;
  disabled?: boolean;
}

export function PlayerControls({
  playing,
  currentTime,
  duration,
  onTogglePlay,
  onSeek,
  disabled,
}: PlayerControlsProps) {
  const { t } = useTranslation();
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const clampedCurrent = Math.min(Math.max(0, currentTime), safeDuration);

  return (
    <div className="flex items-center gap-2 w-full">
      <IconButton
        onClick={onTogglePlay}
        size="sm"
        styleMode="tinted"
        variant="primary"
        disabled={disabled || safeDuration === 0}
        tooltip={
          playing
            ? t('audioCompare.pause', 'Pausieren')
            : t('audioCompare.play', 'Abspielen')
        }
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </IconButton>

      <input
        type="range"
        min={0}
        max={safeDuration || 1}
        step={0.01}
        value={clampedCurrent}
        disabled={disabled || safeDuration === 0}
        onChange={(e) => onSeek(parseFloat(e.target.value))}
        aria-label={t('audioCompare.seek', 'Position')}
        className="flex-1 h-1 accent-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
      />

      <span className="text-xs text-text-muted tabular-nums whitespace-nowrap">
        {formatTime(clampedCurrent)} / {formatTime(safeDuration)}
      </span>
    </div>
  );
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
