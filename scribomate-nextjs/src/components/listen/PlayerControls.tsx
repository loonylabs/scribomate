'use client';

/**
 * PlayerControls — the play/pause + skip + chapter-prev/next row.
 *
 * Layout (centered, equal hit areas):
 *   [prev-chapter]   [skip-back-15s]   [BIG play/pause]   [skip-forward-15s]   [next-chapter]
 *
 * Play/Pause is the dominant target (~64px), surrounding controls are
 * smaller but still tap-comfortable (≥44px). Disabled state when nothing
 * is playable.
 */

import React from 'react';
import { Pause, Play, RotateCcw, RotateCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

const SKIP_SECONDS = 15;

function SkipIcon({ direction, className }: { direction: 'back' | 'forward'; className?: string }) {
  const Arrow = direction === 'back' ? RotateCcw : RotateCw;
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <Arrow className="w-7 h-7" strokeWidth={2.25} />
      <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums mt-[2px]">
        {SKIP_SECONDS}
      </span>
    </span>
  );
}

export interface PlayerControlsProps {
  isPlaying: boolean;
  canPlay: boolean;
  hasPreviousTrack: boolean;
  hasNextTrack: boolean;
  onTogglePlay: () => void;
  onSkipBackward: () => void;
  onSkipForward: () => void;
  onPreviousTrack: () => void;
  onNextTrack: () => void;
}

export function PlayerControls({
  isPlaying,
  canPlay,
  hasPreviousTrack,
  hasNextTrack,
  onTogglePlay,
  onSkipBackward,
  onSkipForward,
  onPreviousTrack,
  onNextTrack,
}: PlayerControlsProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-center gap-3 sm:gap-6">
      <button
        type="button"
        onClick={onPreviousTrack}
        disabled={!hasPreviousTrack}
        aria-label={t('player.controls.previousChapter')}
        className={cn(
          'inline-flex items-center justify-center w-11 h-11 rounded-full transition-all',
          'text-text-secondary hover:text-text-primary hover:bg-highlight-hover',
          'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent',
        )}
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      <button
        type="button"
        onClick={onSkipBackward}
        disabled={!canPlay}
        aria-label={t('player.controls.skipBack')}
        className={cn(
          'inline-flex items-center justify-center w-12 h-12 rounded-full transition-all',
          'text-text-secondary hover:text-text-primary hover:bg-highlight-hover',
          'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent',
        )}
      >
        <SkipIcon direction="back" />
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        disabled={!canPlay}
        aria-label={isPlaying ? t('player.controls.pause') : t('player.controls.play')}
        className={cn(
          'inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full transition-all',
          'bg-text-primary text-panel shadow-lg',
          'hover:scale-105 active:scale-95',
          'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:scale-100',
        )}
      >
        {isPlaying ? (
          <Pause className="w-8 h-8 sm:w-10 sm:h-10" />
        ) : (
          <Play className="w-8 h-8 sm:w-10 sm:h-10 ml-1" />
        )}
      </button>

      <button
        type="button"
        onClick={onSkipForward}
        disabled={!canPlay}
        aria-label={t('player.controls.skipForward')}
        className={cn(
          'inline-flex items-center justify-center w-12 h-12 rounded-full transition-all',
          'text-text-secondary hover:text-text-primary hover:bg-highlight-hover',
          'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent',
        )}
      >
        <SkipIcon direction="forward" />
      </button>

      <button
        type="button"
        onClick={onNextTrack}
        disabled={!hasNextTrack}
        aria-label={t('player.controls.nextChapter')}
        className={cn(
          'inline-flex items-center justify-center w-11 h-11 rounded-full transition-all',
          'text-text-secondary hover:text-text-primary hover:bg-highlight-hover',
          'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent',
        )}
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}
