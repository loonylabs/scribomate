// @vitest-environment jsdom
/**
 * useAdventureMapLayout — module cache per adventureId. Guarantees that
 * multiple consumers (map route + travel overlay + game-shell pre-compute)
 * share the same layout computation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  useAdventureMapLayout,
  __resetAdventureMapLayoutCache,
} from '@/lib/hooks/adventure/useAdventureMapLayout';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';

const buildLayoutMock = vi.fn();
const buildVoronoiCellsMock = vi.fn();

vi.mock('@/lib/services/adventure/mapLayout', () => ({
  buildLayout: (...args: unknown[]) => buildLayoutMock(...args),
  buildVoronoiCells: (...args: unknown[]) => buildVoronoiCellsMock(...args),
  hashStringToInt: (s: string) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h) || 1;
  },
}));

const mockSkeleton = {} as AdventureSkeleton;

describe('useAdventureMapLayout', () => {
  beforeEach(() => {
    __resetAdventureMapLayoutCache();
    buildLayoutMock.mockReset();
    buildVoronoiCellsMock.mockReset();
  });

  it('returns null while skeleton is null', () => {
    const { result } = renderHook(() => useAdventureMapLayout('a1', null));
    expect(result.current).toBeNull();
    expect(buildLayoutMock).not.toHaveBeenCalled();
  });

  it('returns null while layout is loading async', () => {
    buildLayoutMock.mockReturnValue([
      { id: 'l1', x: 100, y: 100, biome: 'forest' },
    ]);
    buildVoronoiCellsMock.mockReturnValue(new Promise(() => undefined));

    const { result } = renderHook(() =>
      useAdventureMapLayout('a1', mockSkeleton),
    );
    expect(result.current).toBeNull();
  });

  it('resolves with layout once Voronoi cells are computed', async () => {
    buildLayoutMock.mockReturnValue([
      { id: 'l1', x: 100, y: 100, biome: 'forest' },
    ]);
    buildVoronoiCellsMock.mockResolvedValue([
      { biome: 'forest', path: 'M0 0' },
    ]);

    const { result } = renderHook(() =>
      useAdventureMapLayout('a1', mockSkeleton),
    );

    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.nodes).toHaveLength(1);
    expect(result.current?.cells).toHaveLength(1);
  });

  it('caches per adventureId — second hook for same id reuses the promise', async () => {
    buildLayoutMock.mockReturnValue([
      { id: 'l1', x: 100, y: 100, biome: 'forest' },
    ]);
    buildVoronoiCellsMock.mockResolvedValue([
      { biome: 'forest', path: 'M0 0' },
    ]);

    const h1 = renderHook(() =>
      useAdventureMapLayout('adventure-A', mockSkeleton),
    );
    await waitFor(() => expect(h1.result.current).not.toBeNull());

    const h2 = renderHook(() =>
      useAdventureMapLayout('adventure-A', mockSkeleton),
    );
    await waitFor(() => expect(h2.result.current).not.toBeNull());

    expect(buildLayoutMock).toHaveBeenCalledTimes(1);
    expect(buildVoronoiCellsMock).toHaveBeenCalledTimes(1);
  });

  it('computes separately for different adventureIds (distinct seeds)', async () => {
    buildLayoutMock.mockReturnValue([
      { id: 'l1', x: 100, y: 100, biome: 'forest' },
    ]);
    buildVoronoiCellsMock.mockResolvedValue([
      { biome: 'forest', path: 'M0 0' },
    ]);

    const h1 = renderHook(() =>
      useAdventureMapLayout('adventure-A', mockSkeleton),
    );
    await waitFor(() => expect(h1.result.current).not.toBeNull());

    const h2 = renderHook(() =>
      useAdventureMapLayout('adventure-B', mockSkeleton),
    );
    await waitFor(() => expect(h2.result.current).not.toBeNull());

    expect(buildLayoutMock).toHaveBeenCalledTimes(2);
    expect(buildVoronoiCellsMock).toHaveBeenCalledTimes(2);
  });
});
