/**
 * ImageLightbox - Generic fullscreen image lightbox
 *
 * Minimal overlay that maximizes image size across the viewport.
 * Reusable anywhere small images need an "enlarge" option.
 *
 * Usage:
 *   <ImageLightbox imageUrl={url} onClose={() => setOpen(false)} />
 */

'use client';

import React, { useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Download } from 'lucide-react';
import { logger } from '@/lib/logging';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';

interface ImageLightboxProps {
  imageUrl: string;
  alt?: string;
  onClose: () => void;
  /** Show download button. Default: true */
  showDownload?: boolean;
  /** Filename used for download (without extension). Defaults to 'image'. */
  downloadFilename?: string;
}

export function ImageLightbox({
  imageUrl,
  alt = '',
  onClose,
  showDownload = true,
  downloadFilename = 'image',
}: ImageLightboxProps) {
  // Resolve GDrive refs to a blob URL via the shared cache. The same blob is
  // already populated for display by <GDriveImage> below, so this is a cache
  // hit and incurs no extra network round-trip. For non-GDrive URLs the ref
  // is null and the download falls back to a direct fetch.
  const mediaRef = useMemo(
    () => mediaRefFromProxyUrl(imageUrl, 'section-image'),
    [imageUrl],
  );
  const { blobUrl } = useGDriveMedia(mediaRef);

  // Escape key + body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  // Hide the download button until the GDrive blob is ready. For non-GDrive
  // URLs the fetch fallback works immediately, so the button stays visible.
  const downloadReady = mediaRef ? Boolean(blobUrl) : true;

  const handleDownload = useCallback(async () => {
    const filename = `${downloadFilename.replace(/\s+/g, '-').toLowerCase()}.png`;
    try {
      // Preferred path: GDrive-backed image — read from the cached blob URL
      // that the <img> element already points at. Bypasses the relative-URL
      // trap from `fetch(<bareFileId>)` that returned the page HTML (~20KB)
      // before the storage refactor switched to bare fileIds.
      if (blobUrl) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      // Fallback for non-GDrive URLs (Supabase public, external).
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      logger.error('Download failed', { context: 'ImageLightbox', error: String(error) });
    }
  }, [imageUrl, downloadFilename, blobUrl]);

  // SSR safety
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80
                 animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Action buttons (top-right) */}
      <div
        className="absolute top-4 right-4 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {showDownload && downloadReady && (
          <button
            onClick={handleDownload}
            className="rounded-full bg-black/50 p-2 text-white/80 backdrop-blur-sm
                       transition-colors hover:bg-black/70 hover:text-white"
            aria-label="Download"
          >
            <Download className="h-5 w-5" />
          </button>
        )}
        <button
          onClick={onClose}
          className="rounded-full bg-black/50 p-2 text-white/80 backdrop-blur-sm
                     transition-colors hover:bg-black/70 hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Image — GDrive refs route through the shared blob cache; external
          / Supabase URLs fall through to a plain <img>. */}
      <GDriveImage
        src={imageUrl}
        alt={alt}
        className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain
                   animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      />
    </div>,
    document.body,
  );
}
