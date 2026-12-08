'use client';

/**
 * useMiraCardImages — fetches signed Storage URLs for all 37 Mira cards.
 *
 * Backed by GET /api/mira-cards/card-images, which mints 24h signed URLs.
 * The browser's PWA service worker (sw.ts CacheFirst on supabase storage)
 * caches the image bytes for 90 days, so this hook only triggers a roundtrip
 * on the first visit per session.
 *
 * Returns a Map<cardId, signedUrl> so callers can do `imageUrls.get(card.id)`
 * directly. Cards with missing storage objects return `undefined` from the
 * Map (caller falls back to tone-bg + symbol via MiraCardTile).
 */

import { useEffect, useState } from 'react';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
export interface UseMiraCardImagesResult {
  imageUrls: Map<string, string>;
  isLoading: boolean;
  error: string | null;
}

export interface UseMiraCardImagesOptions {
  /**
   * When false, skips the network roundtrip entirely (returns an empty map,
   * `isLoading: false`). Lets non-Mira callers mount the hook unconditionally
   * — e.g. the audio player only needs the card images when a book actually
   * carries a Mira hero and has no generated illustration. Defaults to true.
   */
  enabled?: boolean;
}

export function useMiraCardImages(
  options: UseMiraCardImagesOptions = {},
): UseMiraCardImagesResult {
  const { enabled = true } = options;
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map());
  const [isLoading, setIsLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    void (async () => {
      try {
        const res = await apiFetch('/api/mira-cards/card-images');
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          if (!cancelled) {
            setError(body.error ?? `HTTP ${res.status}`);
            setIsLoading(false);
          }
          return;
        }
        const data = (await res.json()) as { cards: Record<string, string | null> };
        if (cancelled) return;

        const map = new Map<string, string>();
        for (const [cardId, url] of Object.entries(data.cards)) {
          if (url) map.set(cardId, url);
        }
        setImageUrls(map);
        setIsLoading(false);
      } catch (err) {
        logger.warn('[useMiraCardImages] fetch failed', {
          context: 'useMiraCardImages',
          error: err instanceof Error ? err.message : String(err),
        });
        if (!cancelled) {
          setError(String(err));
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { imageUrls, isLoading, error };
}
