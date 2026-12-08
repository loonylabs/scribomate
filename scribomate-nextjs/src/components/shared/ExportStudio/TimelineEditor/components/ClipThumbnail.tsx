'use client';

/**
 * ClipThumbnail Component
 *
 * Displays an image thumbnail within a timeline clip.
 * Uses background-image with repeat-x to tile horizontally
 * when the clip is wider than the image aspect ratio.
 *
 * Story 2: Image Track clip thumbnails.
 * @updated v1.1 - Horizontal tiling for full-height images
 */

import React, { useState } from 'react';
import type { ClipThumbnailProps } from '../TimelineEditor.types';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';

/**
 * Thumbnail image for a timeline clip.
 * Fills the full height and tiles horizontally if needed.
 */
export function ClipThumbnail({ imageUrl, alt }: ClipThumbnailProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  // Timeline clip thumbnails: wrap the legacy proxy-URL string in a
  // MediaRef and resolve via the shared blob cache. Story 3 will rework
  // the full Timeline pipeline to pass MediaRef end-to-end.
  const mediaRef = mediaRefFromProxyUrl(imageUrl, 'section-image');
  const { blobUrl } = useGDriveMedia(mediaRef);
  // Never fall back to a bare fileId — that becomes a relative URL in the browser.
  // Show the loading skeleton until the blob cache resolves a safe blob: URL.
  const effectiveUrl = blobUrl ?? undefined;

  const handleLoad = () => {
    setIsLoading(false);
  };

  const handleError = () => {
    setIsLoading(false);
    setHasError(true);
  };

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Loading state (also shown while waiting for blob URL) */}
      {(isLoading || !effectiveUrl) && !hasError && (
        <div className="absolute inset-0 bg-surface animate-pulse" />
      )}

      {/* Error state */}
      {hasError && (
        <div className="absolute inset-0 bg-surface flex items-center justify-center">
          <span className="text-text-muted text-xs">No image</span>
        </div>
      )}

      {/* Hidden image for load detection — only when blob URL is ready */}
      {!hasError && effectiveUrl && (
        <img
          // eslint-disable-next-line no-restricted-syntax -- effectiveUrl is already a resolved blob URL from useGDriveMedia above.
          src={effectiveUrl}
          alt=""
          className="sr-only"
          onLoad={handleLoad}
          onError={handleError}
          aria-hidden="true"
        />
      )}

      {/* Background image with horizontal tiling — only when blob URL is ready */}
      {!hasError && effectiveUrl && (
        <div
          role="img"
          aria-label={alt}
          className={`
            absolute inset-0
            transition-opacity duration-200
            ${isLoading ? 'opacity-0' : 'opacity-100'}
          `}
          style={{
            backgroundImage: `url(${effectiveUrl})`,
            backgroundSize: 'auto 100%',
            backgroundRepeat: 'repeat-x',
            backgroundPosition: 'left center',
          }}
        />
      )}
    </div>
  );
}
