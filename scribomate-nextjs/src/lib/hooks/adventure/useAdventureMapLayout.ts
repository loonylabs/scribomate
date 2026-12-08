/**
 * useAdventureMapLayout — Shared layout hook for AdventureLocationMap + TravelOverlay.
 *
 * Voronoi cells need a dynamic import of d3-delaunay (async). So that the
 * map route and the travel overlay don't compute twice, the promise is
 * parked in a module-level cache per seed (deterministic from adventureId).
 * The cache lives for the lifetime of the tab — the same adventure visited
 * several times = computed once, instant afterwards.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  buildLayout,
  buildVoronoiCells,
  hashStringToInt,
  type LayoutNode,
  type VoronoiCell,
} from '@/lib/services/adventure/mapLayout';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';

export interface AdventureMapLayoutResult {
  nodes: LayoutNode[];
  cells: VoronoiCell[];
  seed: number;
}

const layoutCache = new Map<number, Promise<AdventureMapLayoutResult>>();

/**
 * Test helper: clears the module cache. Use in tests only.
 */
export function __resetAdventureMapLayoutCache(): void {
  layoutCache.clear();
}

export function useAdventureMapLayout(
  adventureId: string,
  skeleton: AdventureSkeleton | null,
): AdventureMapLayoutResult | null {
  const seed = useMemo(() => hashStringToInt(adventureId), [adventureId]);
  const [result, setResult] = useState<AdventureMapLayoutResult | null>(() => {
    // Synchronous initial check: if the promise is already resolved
    // (re-mount in the same session), we show the map without flicker.
    // We can't read the result object synchronously, but the useEffect
    // below picks up the promise immediately.
    return null;
  });

  useEffect(() => {
    if (!skeleton) return;
    let cancelled = false;

    let promise = layoutCache.get(seed);
    if (!promise) {
      promise = (async () => {
        const nodes = buildLayout(skeleton, seed);
        const cells = await buildVoronoiCells(nodes);
        return { nodes, cells, seed };
      })();
      layoutCache.set(seed, promise);
    }

    promise.then(
      (r) => {
        if (!cancelled) setResult(r);
      },
      (err: unknown) => {
        if (!cancelled) {
          // Promise rejection — invalidate the cache so a retry is possible
          if (layoutCache.get(seed) === promise) {
            layoutCache.delete(seed);
          }
          // Re-throw via a setState error? No, leave it null instead. The
          // consumer decides how to handle "no layout".
          // eslint-disable-next-line no-console
          console.error('[useAdventureMapLayout] layout failed', err);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [seed, skeleton]);

  return result;
}
