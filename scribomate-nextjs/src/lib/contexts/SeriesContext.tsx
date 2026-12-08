'use client';

/**
 * SeriesContext - Series data context for Next.js
 *
 * Manages series and episode data from cnt_series and cnt_series_episodes tables.
 * Provides series-level operations separate from book-level operations.
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  ReactNode,
  useEffect,
} from 'react';
import { useAuth } from './AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type { Series, SeriesEpisode, SeriesData } from '@/types/series.types';
import type { CascadeDeleteOptions } from '@/types/delete-preview.types';

// Re-export types for convenience
export type { Series, SeriesEpisode, SeriesData } from '@/types/series.types';

// Context type
interface SeriesContextType {
  // Series state
  seriesList: Series[];
  currentSeries: Series | null;
  isLoadingSeries: boolean;
  seriesError: string | null;

  // Episode state
  episodes: SeriesEpisode[];
  isLoadingEpisodes: boolean;

  // Series operations
  loadSeries: () => Promise<void>;
  loadSeriesById: (seriesId: string) => Promise<Series | null>;
  createSeries: (worldId: string, title: string, options?: { description?: string; seriesData?: Record<string, unknown> }) => Promise<Series>;
  updateSeries: (seriesId: string, updates: { title?: string; description?: string; status?: string; seriesData?: Record<string, unknown>; displayOrder?: number }) => Promise<Series>;
  deleteSeries: (seriesId: string, cascadeOptions?: CascadeDeleteOptions) => Promise<void>;
  setCurrentSeries: (series: Series | null) => void;

  // Series data merge (atomic field-level update)
  updateSeriesDataField: (seriesId: string, fieldUpdates: Partial<SeriesData>) => Promise<Series>;

  // Episode operations
  loadEpisodes: (seriesId: string) => Promise<void>;
  createEpisode: (seriesId: string, title: string, options?: { description?: string; episodeNumber?: number; bookId?: string }) => Promise<SeriesEpisode>;
  updateEpisode: (seriesId: string, episodeId: string, updates: Record<string, unknown>) => Promise<SeriesEpisode>;
  deleteEpisode: (seriesId: string, episodeId: string, cascadeOptions?: CascadeDeleteOptions) => Promise<void>;
}

const SeriesContext = createContext<SeriesContextType | undefined>(undefined);

export const SeriesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated, role, accountStatus } = useAuth();

  // Series state
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [currentSeries, setCurrentSeries] = useState<Series | null>(null);
  const [isLoadingSeries, setIsLoadingSeries] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);

  // Episode state
  const [episodes, setEpisodes] = useState<SeriesEpisode[]>([]);
  const [isLoadingEpisodes, setIsLoadingEpisodes] = useState(false);

  // =========================================================================
  // Series operations
  // =========================================================================

  const loadSeries = useCallback(async (): Promise<void> => {
    // Skip loading if not authenticated or pending user (proxy blocks with 403)
    if (!isAuthenticated || (accountStatus === 'pending' && role === 'user')) return;

    setIsLoadingSeries(true);
    setSeriesError(null);

    try {
      const response = await apiClient.get<{ success: boolean; series: Series[] }>('/api/series');
      if (response.success) {
        setSeriesList(response.series);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load series';
      setSeriesError(errorMessage);
      logger.error('Failed to load series', { context: 'SeriesContext', error: errorMessage });
    } finally {
      setIsLoadingSeries(false);
    }
  }, [isAuthenticated, role, accountStatus]);

  const loadSeriesById = useCallback(async (seriesId: string): Promise<Series | null> => {
    if (!isAuthenticated) return null;

    setIsLoadingSeries(true);
    setSeriesError(null);

    try {
      const response = await apiClient.get<{ success: boolean; series: Series; episodes: SeriesEpisode[] }>(
        `/api/series/${seriesId}`
      );
      if (response.success) {
        setCurrentSeries(response.series);
        setEpisodes(response.episodes);
        return response.series;
      }
      return null;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load series';
      setSeriesError(errorMessage);
      logger.error('Failed to load series by ID', {
        context: 'SeriesContext',
        error: errorMessage,
      });
      return null;
    } finally {
      setIsLoadingSeries(false);
    }
  }, [isAuthenticated]);

  const createSeries = useCallback(async (
    worldId: string,
    title: string,
    options?: { description?: string; seriesData?: Record<string, unknown> }
  ): Promise<Series> => {
    const response = await apiClient.post<{ success: boolean; series: Series }>('/api/series', {
      worldId,
      title,
      ...options,
    });
    if (response.success) {
      setSeriesList((prev) => [response.series, ...prev]);
      return response.series;
    }
    throw new Error('Failed to create series');
  }, []);

  const updateSeries = useCallback(async (
    seriesId: string,
    updates: { title?: string; description?: string; status?: string; seriesData?: Record<string, unknown>; displayOrder?: number }
  ): Promise<Series> => {
    const response = await apiClient.put<{ success: boolean; series: Series }>(
      `/api/series/${seriesId}`,
      updates
    );
    if (response.success) {
      setSeriesList((prev) => prev.map((s) => (s.id === seriesId ? response.series : s)));
      if (currentSeries?.id === seriesId) {
        setCurrentSeries(response.series);
      }
      return response.series;
    }
    throw new Error('Failed to update series');
  }, [currentSeries]);

  const deleteSeries = useCallback(async (seriesId: string, cascadeOptions?: CascadeDeleteOptions): Promise<void> => {
    const body = cascadeOptions ? { cascadeOptions } : undefined;
    await apiClient.delete(`/api/series/${seriesId}`, body);
    setSeriesList((prev) => prev.filter((s) => s.id !== seriesId));
    if (currentSeries?.id === seriesId) {
      setCurrentSeries(null);
      setEpisodes([]);
    }
  }, [currentSeries]);

  // =========================================================================
  // Series data merge (atomic field-level update via PATCH)
  // =========================================================================

  const updateSeriesDataField = useCallback(async (
    seriesId: string,
    fieldUpdates: Partial<SeriesData>
  ): Promise<Series> => {
    const response = await apiClient.patch<{ success: boolean; series: Series }>(
      `/api/series/${seriesId}/data`,
      fieldUpdates
    );
    if (response.success) {
      setSeriesList((prev) => prev.map((s) => (s.id === seriesId ? response.series : s)));
      if (currentSeries?.id === seriesId) {
        setCurrentSeries(response.series);
      }
      return response.series;
    }
    throw new Error('Failed to update series data');
  }, [currentSeries]);

  // =========================================================================
  // Episode operations
  // =========================================================================

  const loadEpisodes = useCallback(async (seriesId: string): Promise<void> => {
    if (!isAuthenticated) return;

    setIsLoadingEpisodes(true);

    try {
      const response = await apiClient.get<{ success: boolean; series: Series; episodes: SeriesEpisode[] }>(
        `/api/series/${seriesId}`
      );
      if (response.success) {
        setEpisodes(response.episodes);
      }
    } catch (error) {
      logger.error('Failed to load episodes', {
        context: 'SeriesContext',
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsLoadingEpisodes(false);
    }
  }, [isAuthenticated]);

  const createEpisode = useCallback(async (
    seriesId: string,
    title: string,
    options?: { description?: string; episodeNumber?: number; bookId?: string }
  ): Promise<SeriesEpisode> => {
    const response = await apiClient.post<{ success: boolean; episode: SeriesEpisode }>(
      `/api/series/${seriesId}/episodes`,
      { title, ...options }
    );
    if (response.success) {
      setEpisodes((prev) => [...prev, response.episode]);
      return response.episode;
    }
    throw new Error('Failed to create episode');
  }, []);

  const updateEpisode = useCallback(async (
    seriesId: string,
    episodeId: string,
    updates: Record<string, unknown>
  ): Promise<SeriesEpisode> => {
    const response = await apiClient.put<{ success: boolean; episode: SeriesEpisode }>(
      `/api/series/${seriesId}/episodes/${episodeId}`,
      updates
    );
    if (response.success) {
      setEpisodes((prev) => prev.map((e) => (e.id === episodeId ? response.episode : e)));
      return response.episode;
    }
    throw new Error('Failed to update episode');
  }, []);

  const deleteEpisode = useCallback(async (seriesId: string, episodeId: string, cascadeOptions?: CascadeDeleteOptions): Promise<void> => {
    const body = cascadeOptions ? { cascadeOptions } : undefined;
    await apiClient.delete(`/api/series/${seriesId}/episodes/${episodeId}`, body);
    setEpisodes((prev) => prev.filter((e) => e.id !== episodeId));
  }, []);

  // Auto-load series on auth
  useEffect(() => {
    if (isAuthenticated) {
      loadSeries();
    }
  }, [isAuthenticated, loadSeries]);

  // Memoized context value
  const value = useMemo<SeriesContextType>(() => ({
    seriesList,
    currentSeries,
    isLoadingSeries,
    seriesError,
    episodes,
    isLoadingEpisodes,
    loadSeries,
    loadSeriesById,
    createSeries,
    updateSeries,
    deleteSeries,
    setCurrentSeries,
    updateSeriesDataField,
    loadEpisodes,
    createEpisode,
    updateEpisode,
    deleteEpisode,
  }), [
    seriesList,
    currentSeries,
    isLoadingSeries,
    seriesError,
    episodes,
    isLoadingEpisodes,
    loadSeries,
    loadSeriesById,
    createSeries,
    updateSeries,
    deleteSeries,
    updateSeriesDataField,
    loadEpisodes,
    createEpisode,
    updateEpisode,
    deleteEpisode,
  ]);

  return <SeriesContext.Provider value={value}>{children}</SeriesContext.Provider>;
};

/**
 * Hook to use series context
 */
export const useSeries = (): SeriesContextType => {
  const context = useContext(SeriesContext);
  if (context === undefined) {
    throw new Error('useSeries must be used within a SeriesProvider');
  }
  return context;
};
