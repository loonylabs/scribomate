'use client';

import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { ReconnectGDriveBanner } from './ReconnectGDriveBanner';
import { cn } from '@/lib/utils';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface GDriveVideoProps
  extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  /** Typed media reference; `null` = nothing to play (renders nothing). */
  mediaRef: MediaRef | null;
  skeletonClassName?: string;
  errorClassName?: string;
}

/**
 * `<GDriveVideo mediaRef={...} controls />`
 *
 * Video counterpart of `GDriveAudio`. Uses the same skeleton/error/banner
 * states — the `<video>` element only renders once the blob URL is ready.
 *
 * Blob-based video playback means the entire file is in-memory before
 * playback starts. Suitable for files up to ~50 MB (moment-videos,
 * short clips). Large story-videos (100+ MB) should use a download button
 * instead — see `buildDownloadUrl(job)`.
 */
export const GDriveVideo = forwardRef<HTMLVideoElement, GDriveVideoProps>(
  function GDriveVideo({ mediaRef, skeletonClassName, errorClassName, className, ...videoProps }, videoRef) {
    const { blobUrl, state, retry } = useGDriveMedia(mediaRef);
    const { t } = useTranslation();

    if (!mediaRef) {
      return null;
    }

    if (state === 'needsAuth') {
      return <ReconnectGDriveBanner compact className={className} />;
    }

    if (state === 'error') {
      // Retry exposed as role="button" span rather than a real <button> so
      // consumers may safely wrap `<GDriveVideo>` in their own clickable
      // shell without breaking HTML button-nesting rules.
      const handleRetry = (e: React.MouseEvent | React.KeyboardEvent) => {
        e.stopPropagation();
        retry();
      };
      return (
        <div
          className={cn(
            'flex items-center gap-2 px-3 py-2 rounded-md bg-panel border border-border text-sm text-text-muted',
            errorClassName ?? className,
          )}
          role="alert"
        >
          <span>{t('storage.videoLoadFailed', 'Video konnte nicht geladen werden')}</span>
          <span
            role="button"
            tabIndex={0}
            onClick={handleRetry}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && handleRetry(e)}
            className="text-accent-violet underline hover:text-accent-violet/80 transition-colors cursor-pointer"
          >
            {t('common.retry', 'Erneut versuchen')}
          </span>
        </div>
      );
    }

    if (state !== 'ready' || !blobUrl) {
      return (
        <div
          className={cn('bg-surface animate-pulse rounded-md aspect-video w-full', skeletonClassName ?? className)}
          role="status"
          aria-label={t('storage.videoLoading', 'Video wird geladen')}
        />
      );
    }

    return <video ref={videoRef} src={blobUrl} className={className} {...videoProps} />;
  },
);
