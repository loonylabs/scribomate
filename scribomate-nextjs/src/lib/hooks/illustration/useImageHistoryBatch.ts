/**
 * useImageHistoryBatch Hook
 *
 * Fetches all moment image histories for a book in a single batch call.
 * Used by the Timeline ImagePickerModal to show base images + variants.
 *
 * @since Image Variant Feature
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { logger } from '@/lib/logging';
import type { HistoryImage } from './useImageHistory';

import { apiFetch } from '@/lib/api/apiFetch';
// =============================================================================
// Types
// =============================================================================

export interface UseImageHistoryBatchParams {
  /** Book ID to fetch all moment images for */
  bookId: string;
  /** Whether to fetch immediately or wait for manual trigger */
  enabled?: boolean;
}

export interface UseImageHistoryBatchReturn {
  /** Map of momentId → array of historical images */
  moments: Record<string, HistoryImage[]>;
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

export function useImageHistoryBatch({
  bookId,
  enabled = false,
}: UseImageHistoryBatchParams): UseImageHistoryBatchReturn {
  const [moments, setMoments] = useState<Record<string, HistoryImage[]>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBatchHistory = useCallback(async () => {
    if (!bookId) return;

    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({ bookId });
      const response = await apiFetch(`/api/images/history-batch?${params.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to fetch batch image history');
      }

      setMoments(data.moments || {});

      logger.debug('[useImageHistoryBatch] Fetched batch history', {
        context: 'useImageHistoryBatch',
        metadata: {
          bookId,
          momentCount: Object.keys(data.moments || {}).length,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch batch image history';
      logger.error('[useImageHistoryBatch] Fetch failed', {
        context: 'useImageHistoryBatch',
        metadata: { error: message, bookId },
      });
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [bookId]);

  // Auto-fetch when enabled
  useEffect(() => {
    if (enabled && bookId) {
      fetchBatchHistory();
    }
  }, [enabled, bookId, fetchBatchHistory]);

  return {
    moments,
    isLoading,
    error,
    refetch: fetchBatchHistory,
  };
}
