/**
 * LazyAudioPlayer
 *
 * Inline audio player that surfaces the GDriveMedia loading state explicitly.
 *
 * Why this exists alongside `<GDriveAudio>`:
 * - The default `<GDriveAudio>` skeleton is `bg-surface animate-pulse`, which
 *   blends into a `bg-surface/50` parent and reads as "nothing is happening"
 *   on quick / cached loads. Here we render an explicit spinner+label.
 * - We don't want a tinted wrapper bleeding into the ready-state: as soon as
 *   the blob is resolved we render a bare `<audio>` tag with no surrounding
 *   chrome.
 *
 * Mounting this component triggers the GDrive blob fetch immediately. Callers
 * that want a click-to-load gate must wrap the mount in their own state.
 */

'use client';

import { useTranslation } from 'react-i18next';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { ReconnectGDriveBanner } from '@/components/shared/ReconnectGDriveBanner';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface LazyAudioPlayerProps {
  mediaRef: MediaRef | null;
}

export function LazyAudioPlayer({ mediaRef }: LazyAudioPlayerProps) {
  const { t } = useTranslation();
  const { blobUrl, state, retry } = useGDriveMedia(mediaRef);

  if (!mediaRef) return null;

  if (state === 'needsAuth') {
    return <ReconnectGDriveBanner compact />;
  }

  if (state === 'error') {
    return (
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-md bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-400"
        role="alert"
      >
        <AlertCircle className="h-4 w-4 flex-shrink-0" />
        <span className="flex-1">
          {t('storage.audioLoadFailed', 'Audio konnte nicht geladen werden')}
        </span>
        <button
          type="button"
          onClick={retry}
          className="text-violet-500 underline hover:text-violet-400 transition-colors"
        >
          {t('common.retry', 'Erneut versuchen')}
        </button>
      </div>
    );
  }

  if (state !== 'ready' || !blobUrl) {
    return (
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-md bg-violet-500/10 border border-violet-500/20 text-sm text-violet-700 dark:text-violet-300"
        role="status"
      >
        <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
        <span>{t('storage.audioLoading', 'Audio wird geladen…')}</span>
      </div>
    );
  }

  return <audio src={blobUrl} controls className="w-full" />;
}
