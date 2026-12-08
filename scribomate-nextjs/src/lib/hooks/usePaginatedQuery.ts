/**
 * Paginated Query Hook
 *
 * A React hook for managing paginated API queries with loading states,
 * error handling, and navigation controls.
 *
 * @module lib/hooks/usePaginatedQuery
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import type { PaginationMeta } from '@/lib/api/pagination';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Paginated API response structure (matches backend paginatedResponse format)
 */
export interface PaginatedApiResponse<T> {
  success: true;
  data: T[];
  meta: {
    pagination: PaginationMeta;
  };
}

/**
 * Configuration options for the paginated query hook
 */
export interface UsePaginatedQueryOptions<T> {
  /**
   * Function that fetches paginated data from the API
   * Should accept page and limit parameters and return a PaginatedApiResponse
   */
  fetcher: (page: number, limit: number) => Promise<PaginatedApiResponse<T>>;

  /**
   * Number of items per page (default: 20)
   */
  initialLimit?: number;

  /**
   * Whether to fetch data immediately on mount (default: true)
   */
  fetchOnMount?: boolean;

  /**
   * Initial page number (default: 1)
   */
  initialPage?: number;

  /**
   * Callback when data is successfully fetched
   */
  onSuccess?: (data: T[], meta: PaginationMeta) => void;

  /**
   * Callback when an error occurs
   */
  onError?: (error: Error) => void;
}

/**
 * Return type for the usePaginatedQuery hook
 */
export interface UsePaginatedQueryResult<T> {
  /** Current page's data */
  data: T[];

  /** Pagination metadata */
  meta: PaginationMeta | null;

  /** Whether a fetch is in progress */
  isLoading: boolean;

  /** Error from the last fetch attempt */
  error: Error | null;

  /** Fetch a specific page */
  fetchPage: (page: number) => Promise<void>;

  /** Go to the next page (if available) */
  nextPage: () => void;

  /** Go to the previous page (if available) */
  prevPage: () => void;

  /** Go to a specific page */
  goToPage: (page: number) => void;

  /** Refresh the current page */
  refresh: () => void;

  /** Reset to the first page */
  reset: () => void;

  /** Whether there is a next page */
  hasNextPage: boolean;

  /** Whether there is a previous page */
  hasPrevPage: boolean;

  /** Current page number */
  currentPage: number;

  /** Total number of pages */
  totalPages: number;

  /** Total number of items */
  totalItems: number;
}

/**
 * Hook for managing paginated API queries
 *
 * @example
 * // Basic usage
 * const {
 *   data: books,
 *   meta,
 *   isLoading,
 *   nextPage,
 *   prevPage,
 *   hasNextPage,
 *   hasPrevPage
 * } = usePaginatedQuery({
 *   fetcher: async (page, limit) => {
 *     const response = await apiFetch(`/api/books?page=${page}&limit=${limit}`);
 *     return response.json();
 *   },
 *   initialLimit: 20
 * });
 *
 * @example
 * // With callbacks
 * const { data, fetchPage } = usePaginatedQuery({
 *   fetcher: fetchBooks,
 *   onSuccess: (data, meta) => console.log(`Loaded ${data.length} items`),
 *   onError: (error) => toast.error(error.message),
 *   fetchOnMount: false // Manual fetch control
 * });
 */
export function usePaginatedQuery<T>({
  fetcher,
  initialLimit = 20,
  fetchOnMount = true,
  initialPage = 1,
  onSuccess,
  onError,
}: UsePaginatedQueryOptions<T>): UsePaginatedQueryResult<T> {
  const [data, setData] = useState<T[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [currentPage, setCurrentPage] = useState(initialPage);

  // Use ref to track if initial fetch has been done
  const initialFetchDone = useRef(false);
  const limitRef = useRef(initialLimit);

  const fetchPage = useCallback(
    async (page: number) => {
      setIsLoading(true);
      setError(null);

      try {
        const result = await fetcher(page, limitRef.current);

        if (result.success) {
          setData(result.data);
          setMeta(result.meta.pagination);
          setCurrentPage(result.meta.pagination.page);
          onSuccess?.(result.data, result.meta.pagination);
        } else {
          throw new Error('Failed to fetch data');
        }
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Unknown error');
        setError(error);
        onError?.(error);
      } finally {
        setIsLoading(false);
      }
    },
    [fetcher, onSuccess, onError]
  );

  // Initial fetch on mount
  useEffect(() => {
    if (fetchOnMount && !initialFetchDone.current) {
      initialFetchDone.current = true;
      fetchPage(initialPage);
    }
  }, [fetchOnMount, initialPage, fetchPage]);

  const nextPage = useCallback(() => {
    if (meta?.hasMore) {
      fetchPage(currentPage + 1);
    }
  }, [meta, currentPage, fetchPage]);

  const prevPage = useCallback(() => {
    if (currentPage > 1) {
      fetchPage(currentPage - 1);
    }
  }, [currentPage, fetchPage]);

  const goToPage = useCallback(
    (page: number) => {
      const totalPages = meta?.totalPages || 1;
      if (page >= 1 && page <= totalPages) {
        fetchPage(page);
      }
    },
    [meta, fetchPage]
  );

  const refresh = useCallback(() => {
    fetchPage(currentPage);
  }, [currentPage, fetchPage]);

  const reset = useCallback(() => {
    setCurrentPage(1);
    fetchPage(1);
  }, [fetchPage]);

  return {
    data,
    meta,
    isLoading,
    error,
    fetchPage,
    nextPage,
    prevPage,
    goToPage,
    refresh,
    reset,
    hasNextPage: meta?.hasMore ?? false,
    hasPrevPage: currentPage > 1,
    currentPage,
    totalPages: meta?.totalPages ?? 0,
    totalItems: meta?.total ?? 0,
  };
}

/**
 * Helper function to create a fetcher for a specific API endpoint
 *
 * @example
 * const fetchBooks = createPaginatedFetcher<Book>('/api/books');
 * const { data } = usePaginatedQuery({ fetcher: fetchBooks });
 */
export function createPaginatedFetcher<T>(
  endpoint: string,
  options?: RequestInit
): (page: number, limit: number) => Promise<PaginatedApiResponse<T>> {
  return async (page: number, limit: number) => {
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', String(limit));

    const response = await apiFetch(url.toString(), {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return response.json();
  };
}
