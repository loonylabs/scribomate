'use client';

import { useEffect, useMemo, useState } from 'react';
import { useGDriveMedia } from './useGDriveMedia';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';

/**
 * Loads any Scribomate image source into an HTMLImageElement (canvas-ready,
 * crossOrigin='anonymous'). Symmetric to <GDriveImage> for the non-DOM path:
 * GDrive fileIds / proxy URLs resolve via useGDriveMedia → blob URL; non-GDrive
 * URLs (Supabase signed, blob:, data:, external) load directly. Consumer
 * never needs to inspect the URL shape — fixes the bare-fileId-leaks-as-
 * relative-URL class of bugs at the source.
 */
export function useImageElement(urlOrFileId: string | null | undefined): {
  image: HTMLImageElement | null;
  loading: boolean;
} {
  const mediaRef = useMemo(
    () => mediaRefFromProxyUrl(urlOrFileId, 'section-image'),
    [urlOrFileId],
  );
  const { blobUrl } = useGDriveMedia(mediaRef);

  // GDrive: wait for the blob URL. Anything else: load the input directly.
  const effectiveUrl = mediaRef ? blobUrl : (urlOrFileId ?? null);

  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loading, setLoading] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!urlOrFileId) {
      setImage(null);
      setLoading(false);
      return;
    }
    if (!effectiveUrl) {
      // Input present, but useGDriveMedia hasn't produced a blob URL yet.
      setImage(null);
      setLoading(true);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setImage(null);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      setImage(img);
      setLoading(false);
    };
    img.onerror = () => {
      if (cancelled) return;
      setImage(null);
      setLoading(false);
    };
    img.src = effectiveUrl;

    return () => {
      cancelled = true;
    };
  }, [effectiveUrl, urlOrFileId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return { image, loading };
}
