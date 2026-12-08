// @vitest-environment jsdom
/**
 * Smoke tests for usePaginatedQuery hook
 *
 * Tests basic functionality: initial fetch, pagination navigation,
 * loading states, error handling, and computed properties.
 */

import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  usePaginatedQuery,
  createPaginatedFetcher,
  type PaginatedApiResponse,
} from '@/lib/hooks/usePaginatedQuery';

// Mock data
interface TestItem {
  id: string;
  name: string;
}

const createMockResponse = (
  page: number,
  limit: number,
  total: number
): PaginatedApiResponse<TestItem> => {
  const totalPages = Math.ceil(total / limit);
  const items: TestItem[] = Array.from({ length: Math.min(limit, total - (page - 1) * limit) }, (_, i) => ({
    id: `item-${(page - 1) * limit + i + 1}`,
    name: `Item ${(page - 1) * limit + i + 1}`,
  }));

  return {
    success: true,
    data: items,
    meta: {
      pagination: {
        page,
        limit,
        offset: (page - 1) * limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    },
  };
};

describe('usePaginatedQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Initial Fetch', () => {
    it('should fetch data on mount when fetchOnMount is true (default)', async () => {
      const mockFetcher = vi.fn().mockResolvedValue(createMockResponse(1, 20, 50));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
        })
      );

      // Initially loading
      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(mockFetcher).toHaveBeenCalledWith(1, 20);
      expect(result.current.data).toHaveLength(20);
      expect(result.current.meta?.total).toBe(50);
    });

    it('should not fetch on mount when fetchOnMount is false', async () => {
      const mockFetcher = vi.fn().mockResolvedValue(createMockResponse(1, 20, 50));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          fetchOnMount: false,
        })
      );

      // Should not be loading or have data
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(0);
      expect(mockFetcher).not.toHaveBeenCalled();
    });

    it('should use initialPage and initialLimit', async () => {
      const mockFetcher = vi.fn().mockResolvedValue(createMockResponse(2, 10, 50));

      renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialPage: 2,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(mockFetcher).toHaveBeenCalledWith(2, 10);
      });
    });
  });

  describe('Pagination Navigation', () => {
    it('should navigate to next page', async () => {
      const mockFetcher = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse(1, 10, 30))
        .mockResolvedValueOnce(createMockResponse(2, 10, 30));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.currentPage).toBe(1);
      expect(result.current.hasNextPage).toBe(true);

      act(() => {
        result.current.nextPage();
      });

      await waitFor(() => {
        expect(result.current.currentPage).toBe(2);
      });

      expect(mockFetcher).toHaveBeenCalledTimes(2);
      expect(mockFetcher).toHaveBeenLastCalledWith(2, 10);
    });

    it('should navigate to previous page', async () => {
      const mockFetcher = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse(2, 10, 30))
        .mockResolvedValueOnce(createMockResponse(1, 10, 30));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialPage: 2,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.currentPage).toBe(2);
      expect(result.current.hasPrevPage).toBe(true);

      act(() => {
        result.current.prevPage();
      });

      await waitFor(() => {
        expect(result.current.currentPage).toBe(1);
      });
    });

    it('should go to specific page', async () => {
      const mockFetcher = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse(1, 10, 50))
        .mockResolvedValueOnce(createMockResponse(3, 10, 50));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.goToPage(3);
      });

      await waitFor(() => {
        expect(result.current.currentPage).toBe(3);
      });

      expect(mockFetcher).toHaveBeenLastCalledWith(3, 10);
    });

    it('should not navigate past boundaries', async () => {
      const mockFetcher = vi.fn().mockResolvedValue(createMockResponse(1, 10, 10));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Only one page of data
      expect(result.current.hasNextPage).toBe(false);
      expect(result.current.hasPrevPage).toBe(false);

      // These should be no-ops
      act(() => {
        result.current.nextPage();
        result.current.prevPage();
      });

      // Fetcher should only have been called once (initial fetch)
      expect(mockFetcher).toHaveBeenCalledTimes(1);
    });
  });

  describe('Refresh and Reset', () => {
    it('should refresh current page', async () => {
      const mockFetcher = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse(2, 10, 30))
        .mockResolvedValueOnce(createMockResponse(2, 10, 30));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialPage: 2,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.refresh();
      });

      await waitFor(() => {
        expect(mockFetcher).toHaveBeenCalledTimes(2);
      });

      expect(mockFetcher).toHaveBeenLastCalledWith(2, 10);
    });

    it('should reset to first page', async () => {
      const mockFetcher = vi
        .fn()
        .mockResolvedValueOnce(createMockResponse(3, 10, 50))
        .mockResolvedValueOnce(createMockResponse(1, 10, 50));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialPage: 3,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.currentPage).toBe(3);
      });

      act(() => {
        result.current.reset();
      });

      await waitFor(() => {
        expect(result.current.currentPage).toBe(1);
      });

      expect(mockFetcher).toHaveBeenLastCalledWith(1, 10);
    });
  });

  describe('Error Handling', () => {
    it('should handle fetch errors', async () => {
      const mockError = new Error('Network error');
      const mockFetcher = vi.fn().mockRejectedValue(mockError);
      const onError = vi.fn();

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          onError,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toEqual(mockError);
      expect(onError).toHaveBeenCalledWith(mockError);
      expect(result.current.data).toHaveLength(0);
    });

    it('should clear error on successful retry', async () => {
      const mockFetcher = vi
        .fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce(createMockResponse(1, 20, 50));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
        })
      );

      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
      });

      act(() => {
        result.current.refresh();
      });

      await waitFor(() => {
        expect(result.current.error).toBeNull();
        expect(result.current.data).toHaveLength(20);
      });
    });
  });

  describe('Callbacks', () => {
    it('should call onSuccess with data and meta', async () => {
      const mockFetcher = vi.fn().mockResolvedValue(createMockResponse(1, 20, 50));
      const onSuccess = vi.fn();

      renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          onSuccess,
        })
      );

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalled();
      });

      expect(onSuccess).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ id: 'item-1' })]),
        expect.objectContaining({ page: 1, total: 50 })
      );
    });
  });

  describe('Computed Properties', () => {
    it('should compute totalPages and totalItems correctly', async () => {
      const mockFetcher = vi.fn().mockResolvedValue(createMockResponse(1, 10, 55));

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          initialLimit: 10,
        })
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.totalPages).toBe(6); // ceil(55/10) = 6
      expect(result.current.totalItems).toBe(55);
    });

    it('should return defaults when no meta available', () => {
      const mockFetcher = vi.fn();

      const { result } = renderHook(() =>
        usePaginatedQuery({
          fetcher: mockFetcher,
          fetchOnMount: false,
        })
      );

      expect(result.current.totalPages).toBe(0);
      expect(result.current.totalItems).toBe(0);
      expect(result.current.hasNextPage).toBe(false);
      expect(result.current.hasPrevPage).toBe(false);
    });
  });
});

describe('createPaginatedFetcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should create a fetcher that builds correct URL', async () => {
    const mockResponse = createMockResponse(2, 15, 100);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockResponse),
    });

    const fetcher = createPaginatedFetcher<TestItem>('/api/test');
    const result = await fetcher(2, 15);

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/test?page=2&limit=15'),
      expect.objectContaining({
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      })
    );

    expect(result.data).toHaveLength(15);
  });

  it('should throw on non-ok response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    });

    const fetcher = createPaginatedFetcher<TestItem>('/api/test');

    await expect(fetcher(1, 20)).rejects.toThrow('HTTP 500: Internal Server Error');
  });
});
