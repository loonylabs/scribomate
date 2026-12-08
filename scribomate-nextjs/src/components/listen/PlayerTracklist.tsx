'use client';

/**
 * PlayerTracklist — list of all chapters with state-dependent actions.
 *
 * - Vertonized + ready: clickable row, jumps the player to that track.
 *   Active track is highlighted.
 * - Not vertonized: greyed row with "🎙 Vertonen" CTA. Click triggers the
 *   TTS generation pipeline (via `onGenerate`). While processing, shows
 *   a spinner; when realtime updates flip `isProcessing → hasAudio`, the
 *   row becomes active by itself.
 * - Content-changed warning: small indicator next to the title when the
 *   cached audio was rendered against an earlier text version.
 */

import React from 'react';
import { Loader2, Mic, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { ResolvedTrack } from '@/lib/hooks/listen/useResolvedTracks';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { usePwaT } from '@/lib/i18n/pwaFallback';

export interface PlayerTracklistProps {
  tracks: ResolvedTrack[];
  currentTrackId: string | null;
  onSelectTrack: (sectionId: string) => void;
  onGenerate: (sectionId: string) => void;
  /** True for the row whose generate-button was just clicked but before the
   *  server confirms a job. Prevents spamming the button. */
  pendingSectionIds: Set<string>;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlayerTracklist({
  tracks,
  currentTrackId,
  onSelectTrack,
  onGenerate,
  pendingSectionIds,
}: PlayerTracklistProps) {
  const { t } = useTranslation();
  const tPwa = usePwaT();
  const { isOnline } = useOnlineStatus();

  return (
    <ul className="flex flex-col gap-1">
      {tracks.map((track, index) => {
        const isActive = track.id === currentTrackId;
        const isPending = pendingSectionIds.has(track.id);
        const isProcessing = track.isProcessing || isPending;
        const isPlayable = track.hasAudio && track.blobUrl != null;
        // Vertonized chapter whose blob is still streaming in — must NOT
        // be treated as "needs vertonization" (would re-vertonize an
        // existing track on click). Show loading state instead.
        const isLoadingBlob = track.hasAudio && track.blobUrl == null;
        // Vertonen requires network. Offline → disable the row for ungenerated
        // tracks; playable rows still work (audio comes from blob cache).
        const offlineLockedForGenerate = !track.hasAudio && !isOnline;

        return (
          <li key={track.id}>
            <button
              type="button"
              onClick={() => {
                if (isPlayable) onSelectTrack(track.id);
                else if (isLoadingBlob) {
                  /* still loading — silently no-op */
                } else if (!isProcessing && !offlineLockedForGenerate) {
                  onGenerate(track.id);
                }
              }}
              disabled={isProcessing || isLoadingBlob || offlineLockedForGenerate}
              title={offlineLockedForGenerate ? tPwa('pwa.offline.aiButtonTooltip') : undefined}
              aria-current={isActive ? 'true' : undefined}
              className={cn(
                'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all',
                isActive
                  ? 'bg-highlight border border-border'
                  : 'hover:bg-highlight-hover border border-transparent',
                !isPlayable && !isProcessing && !isLoadingBlob && 'opacity-60',
                offlineLockedForGenerate && 'cursor-not-allowed',
              )}
            >
              <span
                className={cn(
                  'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold tabular-nums',
                  isActive
                    ? 'bg-text-primary text-panel'
                    : 'bg-highlight text-text-muted',
                )}
              >
                {index + 1}
              </span>

              <div className="flex-1 min-w-0">
                <div
                  className={cn(
                    'text-sm font-semibold truncate flex items-center gap-1.5',
                    isActive ? 'text-text-primary' : 'text-text-secondary',
                  )}
                >
                  <span className="truncate">{track.name}</span>
                  {track.contentChanged && (
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-amber-500 flex-shrink-0"
                      aria-label={t('player.tracklist.contentChanged')}
                    />
                  )}
                </div>
                <div className="text-xs text-text-muted mt-0.5">
                  {isPlayable
                    ? formatDuration(track.duration)
                    : isLoadingBlob
                      ? t('player.tracklist.loading', 'Wird geladen…')
                      : isProcessing
                        ? t('player.tracklist.processing')
                        : t('player.tracklist.notVertonized')}
                </div>
              </div>

              {(isProcessing || isLoadingBlob) && (
                <Loader2 className="w-4 h-4 text-text-muted animate-spin" />
              )}
              {!isPlayable && !isProcessing && !isLoadingBlob && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-mint-500/15 text-mint-600 text-xs font-bold tracking-widest uppercase">
                  <Mic className="w-3 h-3" />
                  {t('player.tracklist.vertonize')}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
