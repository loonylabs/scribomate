'use client';

/**
 * PlayerMenu — popover with speed-control + sleep-timer.
 *
 * Triggered by a kebab/menu icon next to the controls. Closes on outside
 * click via a focus-blur sentinel. No portal needed — anchored relative
 * to the trigger.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MoreVertical, Moon, Gauge, Volume2, VolumeX, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface PlayerMenuProps {
  rate: number;
  onRateChange: (rate: number) => void;
  /** Volume 0..1. */
  volume: number;
  onVolumeChange: (volume: number) => void;
  sleepTimerActive: boolean;
  sleepRemainingMs: number | null;
  onSleepStart: (minutes: number) => void;
  onSleepCancel: () => void;
}

const RATES: Array<{ value: number; label: string }> = [
  { value: 0.75, label: '0.75×' },
  { value: 1, label: '1×' },
  { value: 1.25, label: '1.25×' },
  { value: 1.5, label: '1.5×' },
];

const SLEEP_OPTIONS = [15, 30, 60] as const;

function formatRemaining(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlayerMenu({
  rate,
  onRateChange,
  volume,
  onVolumeChange,
  sleepTimerActive,
  sleepRemainingMs,
  onSleepStart,
  onSleepCancel,
}: PlayerMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('player.controls.menu')}
        aria-expanded={open}
        className={cn(
          'inline-flex items-center justify-center w-10 h-10 rounded-full transition-all',
          'text-text-secondary hover:text-text-primary hover:bg-highlight-hover',
          open && 'bg-highlight text-text-primary',
        )}
      >
        <MoreVertical className="w-5 h-5" />
      </button>

      {open && (
        <div
          className={cn(
            'absolute right-0 bottom-full mb-2 z-20 w-64',
            'bg-panel border border-border rounded-2xl shadow-xl p-2',
          )}
        >
          {/* Speed */}
          <div className="px-3 py-2">
            <div className="flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-widest text-text-muted">
              <Gauge className="w-3.5 h-3.5" />
              {t('player.menu.speed')}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {RATES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => {
                    onRateChange(r.value);
                  }}
                  className={cn(
                    'px-2 py-1.5 rounded-lg text-sm font-semibold transition-all',
                    rate === r.value
                      ? 'bg-text-primary text-panel'
                      : 'bg-highlight text-text-secondary hover:bg-highlight-hover',
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-border my-1" />

          {/* Volume */}
          <div className="px-3 py-2">
            <div className="flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-widest text-text-muted">
              {volume <= 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {t('player.menu.volume')}
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label={t('player.menu.volume')}
              className="w-full h-1.5 rounded-full bg-highlight accent-text-primary cursor-pointer"
            />
          </div>

          <div className="border-t border-border my-1" />

          {/* Sleep timer */}
          <div className="px-3 py-2">
            <div className="flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-widest text-text-muted">
              <Moon className="w-3.5 h-3.5" />
              {t('player.menu.sleepTimer')}
            </div>
            {sleepTimerActive && sleepRemainingMs !== null ? (
              <div className="flex items-center justify-between bg-highlight rounded-lg px-3 py-2">
                <span className="text-sm font-semibold text-text-primary tabular-nums">
                  {t('player.menu.sleepTimerActive', { time: formatRemaining(sleepRemainingMs) })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSleepCancel();
                    close();
                  }}
                  aria-label={t('player.menu.sleepTimerOff')}
                  className="text-text-muted hover:text-text-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                {SLEEP_OPTIONS.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => {
                      onSleepStart(minutes);
                      close();
                    }}
                    className="px-2 py-1.5 rounded-lg text-sm font-semibold bg-highlight text-text-secondary hover:bg-highlight-hover transition-all"
                  >
                    {t('player.menu.sleepTimerMinutes', { minutes })}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
