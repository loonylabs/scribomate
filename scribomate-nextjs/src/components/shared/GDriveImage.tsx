'use client';

import React, { useEffect } from 'react';
import { ImageOff, RefreshCw } from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { ReconnectGDriveBanner } from './ReconnectGDriveBanner';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

type BaseImgProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'>;

interface CommonProps extends BaseImgProps {
  fallbackClassName?: string;
}

/**
 * Transitional prop: an untyped proxy-URL string (or legacy `/api/storage/proxy?...`).
 *
 * The component internally wraps the string in `mediaRefFromProxyUrl` and
 * drives the new hook. Prefer `mediaRef` for new code; `src` exists only
 * to keep existing call-sites compiling during the re02 migration window.
 */
interface LegacySrcProps extends CommonProps {
  src: string | undefined;
  mediaRef?: never;
}

/**
 * Preferred shape: a typed `MediaRef` (or `null`). No URL-strings in the
 * signal path — impossible to accidentally feed a Railway-proxy URL into
 * the render tree.
 */
interface MediaRefProps extends CommonProps {
  mediaRef: MediaRef | null;
  src?: never;
}

export type GDriveImageProps = LegacySrcProps | MediaRefProps;

/**
 * GDriveImage
 *
 * Renders a user-owned Google Drive image. The `<img>` element is NEVER
 * rendered with a proxy-URL string — it waits for a blob URL via the
 * shared `blobCache`. This eliminates the Railway-egress that would
 * otherwise flow before the bypass-hook resolves.
 *
 * Prop variants:
 * - `<GDriveImage mediaRef={ref} />` — preferred, typed.
 * - `<GDriveImage src={proxyUrlString} />` — legacy; the string is
 *   normalised into a MediaRef via `mediaRefFromProxyUrl` at render time.
 *
 * Both shapes feed the same `useGDriveMedia` hook (single code path, single
 * skeleton/error/needsAuth UI). The legacy `src` prop is kept for call-site
 * compatibility; once all consumers have migrated it can be removed.
 */
export function GDriveImage(props: GDriveImageProps) {
  const { t } = { t: (_: string, fallback: string) => fallback };

  let mediaRef: MediaRef | null = null;
  if ('mediaRef' in props && props.mediaRef !== undefined) {
    mediaRef = props.mediaRef;
  } else if ('src' in props && typeof props.src === 'string') {
    // Legacy path: wrap a proxy URL in MediaRef. Non-proxy URLs (external,
    // blob:, data:) return null → component renders fallback. Default cache
    // policy matches images (immutable-long).
    mediaRef = mediaRefFromProxyUrl(props.src, 'section-image');
  }

  // CRITICAL: destructure `src` and `mediaRef` out of `rest` so the
  // `{...rest}` spread below cannot overwrite the `src` attribute on
  // the rendered <img>. Without this, `src` leaks through `rest` and
  // overrides `src={blobUrl}` → browser requests the bare fileId as a
  // relative URL → 404 on `/whiteboard/<fileId>`.
  const { alt, className, fallbackClassName, src: _src, mediaRef: _mediaRef, ...rest } = props as CommonProps & { src?: string; mediaRef?: MediaRef | null };
  const { setGoogleAuthRequired } = useAuth();
  const { blobUrl, state, retry, error } = useGDriveMedia(mediaRef);

  // Trigger the global re-auth banner when the media resolution reports a
  // missing GDrive token. Must run in an effect — calling setState during
  // render raises React's "Cannot update a component while rendering" warn.
  useEffect(() => {
    if (state === 'needsAuth') {
      setGoogleAuthRequired?.(true);
    }
  }, [state, setGoogleAuthRequired]);

  // When in legacy mode and we have a truthy src but couldn't parse a
  // MediaRef out of it, fall back to plain <img> with the original URL
  // (e.g. Supabase public URL, external URL). No Railway involvement either
  // way — blob-cache is a no-op for those.
  if (!mediaRef && 'src' in props && props.src) {
    return (
      <img
        // eslint-disable-next-line no-restricted-syntax -- GDriveImage itself: non-GDrive URLs pass through unchanged.
        src={props.src}
        alt={alt}
        className={className}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        {...(rest as any)}
      />
    );
  }

  if (!mediaRef) {
    return null;
  }

  if (state === 'needsAuth') {
    return <ReconnectGDriveBanner compact className={className} />;
  }

  if (state === 'error') {
    // Retry is exposed via a role="button" span, not a <button> element.
    // Consumers often wrap `<GDriveImage>` in their own clickable shell
    // (e.g. a thumbnail picker wraps it in a `<button onClick={select}>`),
    // and nesting a real button there would break HTML validation.
    const handleRetry = (e: React.MouseEvent | React.KeyboardEvent) => {
      e.stopPropagation();
      retry();
    };
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center bg-panel border border-border rounded-md p-4 text-center gap-2',
          fallbackClassName ?? className,
        )}
        role="alert"
        title={error?.message}
      >
        <ImageOff className="h-8 w-8 text-text-muted opacity-60" />
        <p className="text-xs text-text-muted">Bild konnte nicht geladen werden</p>
        <span
          role="button"
          tabIndex={0}
          onClick={handleRetry}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && handleRetry(e)}
          className="text-[10px] text-accent-violet underline hover:text-accent-violet/80 transition-colors inline-flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="h-2 w-2" />
          Erneut versuchen
        </span>
      </div>
    );
  }

  if (state !== 'ready' || !blobUrl) {
    return (
      <div
        className={cn('bg-surface animate-pulse rounded', fallbackClassName ?? className)}
        role="status"
        aria-label="Bild wird geladen"
      />
    );
  }

  return (
    <img
      // eslint-disable-next-line no-restricted-syntax -- GDriveImage itself: the resolved blob URL is the intended src.
      src={blobUrl}
      alt={alt}
      className={className}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {...(rest as any)}
    />
  );
}
