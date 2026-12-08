// @vitest-environment jsdom
/**
 * useEnsureSeries Hook Tests
 *
 * Tests on-demand series creation for books entering BookCreator.
 *
 * @since BS02 - Book Creator Series Integration
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';

// Mock dependencies
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('@/lib/contexts/SeriesContext', () => ({
  useSeries: vi.fn(),
  SeriesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { useEnsureSeries } from '@/lib/hooks/useEnsureSeries';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { apiClient } from '@/lib/services/api.client';

describe('useEnsureSeries', () => {
  const mockCreateSeries = vi.fn();
  const mockLoadSeriesById = vi.fn();
  const mockCreateEpisode = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useSeries).mockReturnValue({
      createSeries: mockCreateSeries,
      loadSeriesById: mockLoadSeriesById,
      createEpisode: mockCreateEpisode,
      currentSeries: null,
      seriesList: [],
      isLoadingSeries: false,
      seriesError: null,
      episodes: [],
      isLoadingEpisodes: false,
      loadSeries: vi.fn(),
      updateSeries: vi.fn(),
      deleteSeries: vi.fn(),
      setCurrentSeries: vi.fn(),
      updateSeriesDataField: vi.fn(),
      loadEpisodes: vi.fn(),
      updateEpisode: vi.fn(),
      deleteEpisode: vi.fn(),
    } as never);

    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: { book: { title: 'Test Book' } },
      updateData: vi.fn(),
      isLoading: false,
      getActiveBookId: vi.fn(),
    } as never);
  });

  it('returns isReady=false when bookId is null (waiting for input)', () => {
    const { result } = renderHook(() => useEnsureSeries(null, null));
    expect(result.current.isReady).toBe(false);
    expect(result.current.seriesId).toBeNull();
  });

  it('returns isReady=false when worldId is null (waiting for input)', () => {
    const { result } = renderHook(() => useEnsureSeries('book-1', null));
    expect(result.current.isReady).toBe(false);
  });

  it('returns isReady=true when skip=true', () => {
    const { result } = renderHook(() => useEnsureSeries('book-1', 'world-1', { skip: true }));
    expect(result.current.isReady).toBe(true);
  });

  it('loads existing series when book has series_id', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      success: true,
      data: { book: { id: 'book-1', title: 'Test', world_id: 'world-1', series_id: 'series-existing' } },
    });
    mockLoadSeriesById.mockResolvedValue(undefined);

    const { result } = renderHook(() => useEnsureSeries('book-1', 'world-1'));

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    expect(result.current.seriesId).toBe('series-existing');
    expect(mockLoadSeriesById).toHaveBeenCalledWith('series-existing');
    expect(mockCreateSeries).not.toHaveBeenCalled();
  });

  it('creates new series when book has no series_id', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      success: true,
      data: { book: { id: 'book-1', title: 'Test', world_id: 'world-1', series_id: null } },
    });
    mockCreateSeries.mockResolvedValue({ id: 'series-new', title: 'Test Book Series' });
    vi.mocked(apiClient.put).mockResolvedValue({ success: true });
    mockCreateEpisode.mockResolvedValue({ id: 'episode-1' });
    mockLoadSeriesById.mockResolvedValue(undefined);

    const { result } = renderHook(() => useEnsureSeries('book-1', 'world-1'));

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    expect(result.current.seriesId).toBe('series-new');
    expect(mockCreateSeries).toHaveBeenCalledWith('world-1', 'Test Book Series');
    // Book linked to series
    expect(apiClient.put).toHaveBeenCalledWith(
      expect.stringContaining('book-1'),
      expect.objectContaining({ seriesId: 'series-new' })
    );
    // Episode created
    expect(mockCreateEpisode).toHaveBeenCalledWith('series-new', 'Test Book', expect.any(Object));
  });

  it('sets error on API failure', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      success: false,
    });

    const { result } = renderHook(() => useEnsureSeries('book-1', 'world-1'));

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    expect(result.current.error).toBeTruthy();
    expect(result.current.seriesId).toBeNull();
  });

  it('does not double-execute for the same bookId', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      success: true,
      data: { id: 'book-1', title: 'Test', world_id: 'world-1', series_id: 'series-1' },
    });
    mockLoadSeriesById.mockResolvedValue(undefined);

    const { result, rerender } = renderHook(() => useEnsureSeries('book-1', 'world-1'));

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    rerender();
    rerender();

    // Only one API call despite rerenders
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });
});
