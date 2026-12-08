/**
 * useGenerationPreview — lazy-load hook for the TTI generation preview.
 *
 * Fetches from GET /api/exports/generation-preview on first expand.
 * Caches the result for the lifetime of the hook instance.
 *
 * @since Generation Preview Feature (Story 2)
 */

import { useCallback, useRef, useState } from 'react';
import type { GenerationPreviewResponse } from '@/lib/api/schemas/illustration.schemas';

import { apiFetch } from '@/lib/api/apiFetch';
export type GenerationPreviewContext =
  | {
      useCase: 'character-generate';
      bookId: string;
      characterId: string;
      /** R40: renamed from outfitId. */
      variantId?: string;
      /** User-picked identity ref (from CharacterIdentityPickerModal) — mirrored into preview so the wrapped finalPrompt matches the actual generate call. */
      identityRefStoragePath?: string;
    }
  | {
      useCase: 'character-variant';
      bookId: string;
      characterId: string;
      sourceImageStoragePath: string;
      variationPrompt: string;
      /** R40: renamed from outfitId. */
      variantId?: string;
    }
  | {
      useCase: 'moment-generate';
      bookId: string;
      sectionId: string;
      momentId: string;
      /** Storage paths of user-selected scene ref moments. Empty array = no refs. */
      sceneRefStoragePaths: string[];
    }
  | {
      useCase: 'moment-variant';
      bookId: string;
      sectionId: string;
      momentId: string;
      sourceImageStoragePath: string;
      variationPrompt: string;
      contextImageStoragePath?: string;
    }
  | null;

export interface UseGenerationPreviewResult {
  data: GenerationPreviewResponse | null;
  isLoading: boolean;
  error: string | null;
  hasLoaded: boolean;
  fetchPreview: () => Promise<void>;
  /** Invalidate the cached response and re-fetch. */
  refresh: () => Promise<void>;
}

function contextToQueryString(context: Exclude<GenerationPreviewContext, null>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(context)) {
    if (value === undefined || value === null) continue;
    params.append(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
  }
  return params.toString();
}

export function useGenerationPreview(
  context: GenerationPreviewContext
): UseGenerationPreviewResult {
  const [data, setData] = useState<GenerationPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const doFetch = useCallback(async () => {
    if (!context) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);

    try {
      const qs = contextToQueryString(context);
      const res = await apiFetch(`/api/exports/generation-preview?${qs}`, {
        signal: controller.signal,
      });
      const json = await res.json();

      if (!res.ok) {
        // data.error is an object { code, message } — never use json.error directly
        const message =
          (typeof json.error === 'object' && json.error?.message) ||
          (typeof json.error === 'string' ? json.error : null) ||
          'Preview fetch failed';
        throw new Error(message);
      }

      setData(json as GenerationPreviewResponse);
      setHasLoaded(true);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, [context]);

  const fetchPreview = useCallback(async () => {
    if (hasLoaded || !context) return;
    await doFetch();
  }, [doFetch, hasLoaded, context]);

  const refresh = useCallback(async () => {
    setHasLoaded(false);
    setData(null);
    await doFetch();
  }, [doFetch]);

  return { data, isLoading, error, hasLoaded, fetchPreview, refresh };
}
