'use client';

import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { ReconnectGDriveBanner } from './ReconnectGDriveBanner';
import { cn } from '@/lib/utils';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface GDriveAudioProps
  extends Omit<React.AudioHTMLAttributes<HTMLAudioElement>, 'src'> {
  /** Typed media reference; `null` = nothing to play (renders nothing). */
  mediaRef: MediaRef | null;
  /** Extra classes applied to the skeleton placeholder. */
  skeletonClassName?: string;
  /** Extra classes applied to the error box. */
  errorClassName?: string;
}

/**
 * `<GDriveAudio mediaRef={...} controls />`
 *
 * Renders a native `<audio>` element only once the blob URL has resolved.
 * Shows a skeleton while loading, a ReconnectGDriveBanner when the user has
 * no GDrive token, and a retry-enabled error box on transient fetch failures.
 *
 * Critical invariant: the `<audio>` tag is NEVER rendered with a proxy URL
 * and NEVER with `preload`-triggered pre-fetch against anything but the
 * resolved blob. This is what eliminates Railway egress from media playback.
 */
export const GDriveAudio = forwardRef<HTMLAudioElement, GDriveAudioProps>(
  function GDriveAudio({ mediaRef, skeletonClassName, errorClassName, className, ...audioProps }, audioRef) {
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
      // consumers may safely wrap `<GDriveAudio>` in their own clickable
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
          <span>{t('storage.audioLoadFailed', 'Audio konnte nicht geladen werden')}</span>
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
          className={cn('bg-surface animate-pulse rounded-md h-10 w-full', skeletonClassName ?? className)}
          role="status"
          aria-label={t('storage.audioLoading', 'Audio wird geladen')}
        />
      );
    }

    return <audio ref={audioRef} src={blobUrl} className={className} {...audioProps} />;
  },
);
