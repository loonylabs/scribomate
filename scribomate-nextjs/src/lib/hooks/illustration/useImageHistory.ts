/**
 * useImageHistory Hook
 *
 * Fetches image history for a specific entity (character or moment).
 * Used by the Image Swap feature to show alternative images.
 *
 * @since Image Swap Feature
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { logger } from '@/lib/logging';
import type { HistoryImage } from '@/lib/services/exports/imageHistory.types';

import { apiFetch } from '@/lib/api/apiFetch';
// =============================================================================
// Types
// =============================================================================

export type { HistoryImage };

export interface UseImageHistoryParams {
  /** Book ID for the entity */
  bookId: string;
  /** Entity type - 'character' for character images, 'moment' for section/moment images */
  entityType: 'character' | 'moment';
  /** Entity ID - character ID or moment ID */
  entityId: string;
  /** Whether to fetch immediately or wait for manual trigger */
  enabled?: boolean;
}

export interface UseImageHistoryReturn {
  /** Array of historical images for this entity */
  images: HistoryImage[];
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

export function useImageHistory({
  bookId,
  entityType,
  entityId,
  enabled = false,
}: UseImageHistoryParams): UseImageHistoryReturn {
  const [images, setImages] = useState<HistoryImage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!bookId || !entityId) {
      logger.warn('[useImageHistory] Missing required params', {
        context: 'useImageHistory.fetchHistory',
        metadata: { bookId, entityId },
      });
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        bookId,
        entityType,
        entityId,
      });

      const response = await apiFetch(`/api/images/history?${params.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to fetch image history');
      }

      setImages(data.images || []);

      logger.debug('[useImageHistory] Fetched history', {
        context: 'useImageHistory.fetchHistory',
        metadata: {
          bookId,
          entityType,
          entityId,
          imageCount: data.images?.length || 0,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch image history';
      logger.error('[useImageHistory] Fetch failed', {
        context: 'useImageHistory.fetchHistory',
        metadata: { error: message, bookId, entityType, entityId },
      });
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [bookId, entityType, entityId]);

  // Auto-fetch when enabled
  useEffect(() => {
    if (enabled && bookId && entityId) {
      fetchHistory();
    }
  }, [enabled, bookId, entityId, fetchHistory]);

  return {
    images,
    isLoading,
    error,
    refetch: fetchHistory,
  };
}
