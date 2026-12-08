/**
 * useVideoHistory Hook
 *
 * Fetches video history for a specific moment.
 * Used by the VideoSwapModal to show alternative videos.
 *
 * @since TTV Gallery Feature
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { logger } from '@/lib/logging';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

import { apiFetch } from '@/lib/api/apiFetch';
// =============================================================================
// Types
// =============================================================================

export interface HistoryVideo {
  id: string;
  /**
   * Typed media reference. Render via `<GDriveVideo mediaRef={mediaRef}>` —
   * blob URL via the shared cache, no Railway egress.
   */
  mediaRef: MediaRef | null;
  storagePath: string;
  prompt?: string;
  model?: string;
  durationSeconds?: number;
  aspectRatio?: string;
  hasAudio?: boolean;
  createdAt: string;
  isCurrent: boolean;
}

export interface UseVideoHistoryParams {
  /** Book ID */
  bookId: string;
  /** Moment ID */
  momentId: string;
  /** Whether to fetch immediately or wait */
  enabled?: boolean;
}

export interface UseVideoHistoryReturn {
  /** Array of historical videos for this moment */
  videos: HistoryVideo[];
  /** Loading state */
  isLoading: boolean;
  /** Error message if fetch failed */
  error: string | null;
  /** Manually trigger fetch */
  refetch: () => Promise<void>;
}

// =============================================================================
// Hook Implementation
// =============================================================================

export function useVideoHistory({
  bookId,
  momentId,
  enabled = false,
}: UseVideoHistoryParams): UseVideoHistoryReturn {
  const [videos, setVideos] = useState<HistoryVideo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!bookId || !momentId) {
      logger.warn('[useVideoHistory] Missing required params', {
        context: 'useVideoHistory.fetchHistory',
        metadata: { bookId, momentId },
      });
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await apiFetch(`/api/exports/moment-video/history/${bookId}/moment/${momentId}`
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to fetch video history');
      }

      setVideos(data.videos || []);

      logger.debug('[useVideoHistory] Fetched history', {
        context: 'useVideoHistory.fetchHistory',
        metadata: {
          bookId,
          momentId,
          videoCount: data.videos?.length || 0,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch video history';
      logger.error('[useVideoHistory] Fetch failed', {
        context: 'useVideoHistory.fetchHistory',
        metadata: { error: message, bookId, momentId },
      });
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [bookId, momentId]);

  // Auto-fetch when enabled
  useEffect(() => {
    if (enabled && bookId && momentId) {
      fetchHistory();
    }
  }, [enabled, bookId, momentId, fetchHistory]);

  return {
    videos,
    isLoading,
    error,
    refetch: fetchHistory,
  };
}
