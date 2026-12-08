/**
 * Pagination Helper Tests
 */

import { describe, it, expect, vi } from 'vitest';
import {
  parsePagination,
  createPaginationMeta,
  getPaginationRange,
  validatePaginationParams,
  applyPagination,
} from '@/lib/api/pagination';

describe('parsePagination', () => {
  describe('default behavior', () => {
    it('returns defaults for empty params', () => {
      const params = new URLSearchParams();
      const result = parsePagination(params);

      expect(result).toEqual({ page: 1, limit: 20, offset: 0 });
    });

    it('uses custom defaultLimit from config', () => {
      const params = new URLSearchParams();
      const result = parsePagination(params, { defaultLimit: 50 });

      expect(result.limit).toBe(50);
    });
  });

  describe('page-based pagination', () => {
    it('calculates offset from page correctly', () => {
      const params = new URLSearchParams('page=3&limit=10');
      const result = parsePagination(params);

      expect(result).toEqual({ page: 3, limit: 10, offset: 20 });
    });

    it('handles page=1 correctly', () => {
      const params = new URLSearchParams('page=1&limit=25');
      const result = parsePagination(params);

      expect(result).toEqual({ page: 1, limit: 25, offset: 0 });
    });

    it('handles high page numbers', () => {
      const params = new URLSearchParams('page=100&limit=10');
      const result = parsePagination(params);

      expect(result).toEqual({ page: 100, limit: 10, offset: 990 });
    });
  });

  describe('offset-based pagination', () => {
    it('calculates page from offset correctly', () => {
      const params = new URLSearchParams('offset=30&limit=10');
      const result = parsePagination(params);

      expect(result).toEqual({ page: 4, limit: 10, offset: 30 });
    });

    it('handles offset=0 correctly', () => {
      const params = new URLSearchParams('offset=0&limit=20');
      const result = parsePagination(params);

      expect(result).toEqual({ page: 1, limit: 20, offset: 0 });
    });

    it('handles non-aligned offset (rounds down for page)', () => {
      const params = new URLSearchParams('offset=25&limit=10');
      const result = parsePagination(params);

      // offset 25 with limit 10 means we're on page 3 (floor(25/10) + 1)
      expect(result).toEqual({ page: 3, limit: 10, offset: 25 });
    });
  });

  describe('page takes precedence over offset', () => {
    it('uses page when both provided', () => {
      const params = new URLSearchParams('page=5&offset=0&limit=10');
      const result = parsePagination(params);

      expect(result).toEqual({ page: 5, limit: 10, offset: 40 });
    });
  });

  describe('limit validation', () => {
    it('enforces maxLimit', () => {
      const params = new URLSearchParams('limit=500');
      const result = parsePagination(params, { maxLimit: 100 });

      expect(result.limit).toBe(100);
    });

    it('enforces minLimit', () => {
      const params = new URLSearchParams('limit=0');
      const result = parsePagination(params, { minLimit: 1 });

      expect(result.limit).toBe(1);
    });

    it('uses default config when not specified', () => {
      const params = new URLSearchParams('limit=200');
      const result = parsePagination(params);

      expect(result.limit).toBe(100); // default maxLimit is 100
    });
  });

  describe('invalid input handling', () => {
    it('handles negative page', () => {
      const params = new URLSearchParams('page=-5');
      const result = parsePagination(params);

      expect(result.page).toBe(1);
      expect(result.offset).toBe(0);
    });

    it('handles negative offset', () => {
      const params = new URLSearchParams('offset=-10');
      const result = parsePagination(params);

      expect(result.offset).toBe(0);
    });

    it('handles non-numeric page', () => {
      const params = new URLSearchParams('page=abc');
      const result = parsePagination(params);

      expect(result.page).toBe(1);
    });

    it('handles non-numeric limit', () => {
      const params = new URLSearchParams('limit=xyz');
      const result = parsePagination(params, { defaultLimit: 25 });

      expect(result.limit).toBe(25);
    });
  });
});

describe('createPaginationMeta', () => {
  it('calculates totalPages correctly', () => {
    const meta = createPaginationMeta({ page: 1, limit: 20, offset: 0 }, 55);

    expect(meta.totalPages).toBe(3);
  });

  it('calculates hasMore correctly for first page', () => {
    const meta = createPaginationMeta({ page: 1, limit: 20, offset: 0 }, 55);

    expect(meta.hasMore).toBe(true);
  });

  it('calculates hasMore correctly for middle page', () => {
    const meta = createPaginationMeta({ page: 2, limit: 20, offset: 20 }, 55);

    expect(meta.hasMore).toBe(true);
  });

  it('sets hasMore false on last page', () => {
    const meta = createPaginationMeta({ page: 3, limit: 20, offset: 40 }, 55);

    expect(meta.hasMore).toBe(false);
  });

  it('handles exact page boundary', () => {
    const meta = createPaginationMeta({ page: 2, limit: 20, offset: 20 }, 40);

    expect(meta.totalPages).toBe(2);
    expect(meta.hasMore).toBe(false);
  });

  it('handles zero total', () => {
    const meta = createPaginationMeta({ page: 1, limit: 20, offset: 0 }, 0);

    expect(meta.totalPages).toBe(1); // At least 1 page
    expect(meta.hasMore).toBe(false);
    expect(meta.total).toBe(0);
  });

  it('includes all required fields', () => {
    const meta = createPaginationMeta({ page: 2, limit: 10, offset: 10 }, 100);

    expect(meta).toEqual({
      page: 2,
      limit: 10,
      offset: 10,
      total: 100,
      totalPages: 10,
      hasMore: true,
    });
  });
});

describe('getPaginationRange', () => {
  it('calculates range for first page', () => {
    const range = getPaginationRange({ page: 1, limit: 20, offset: 0 });

    expect(range).toEqual({ from: 0, to: 19 });
  });

  it('calculates range for subsequent pages', () => {
    const range = getPaginationRange({ page: 3, limit: 10, offset: 20 });

    expect(range).toEqual({ from: 20, to: 29 });
  });
});

describe('validatePaginationParams', () => {
  it('returns empty array for valid params', () => {
    const errors = validatePaginationParams({ page: 1, limit: 20, offset: 0 });

    expect(errors).toEqual([]);
  });

  it('validates page minimum', () => {
    const errors = validatePaginationParams({ page: 0, limit: 20, offset: 0 });

    expect(errors).toContain('Page must be at least 1');
  });

  it('validates limit minimum', () => {
    const errors = validatePaginationParams({ page: 1, limit: 0, offset: 0 });

    expect(errors).toContain('Limit must be at least 1');
  });

  it('validates offset minimum', () => {
    const errors = validatePaginationParams({ page: 1, limit: 20, offset: -1 });

    expect(errors).toContain('Offset cannot be negative');
  });

  it('validates offset matches page/limit', () => {
    const errors = validatePaginationParams({ page: 2, limit: 20, offset: 10 });

    expect(errors).toContain('Offset does not match page and limit');
  });
});

describe('applyPagination', () => {
  // Create a mock query builder that mimics Supabase's chainable API
  const createMockQuery = () => {
    const rangeArgs: { from: number; to: number }[] = [];
    const mockQuery = {
      range: vi.fn((from: number, to: number) => {
        rangeArgs.push({ from, to });
        return mockQuery;
      }),
      _rangeArgs: rangeArgs,
    };
    return mockQuery;
  };

  it('applies correct range for first page', () => {
    const mockQuery = createMockQuery();
    const pagination = { page: 1, limit: 20, offset: 0 };

    applyPagination(mockQuery, pagination);

    expect(mockQuery.range).toHaveBeenCalledWith(0, 19);
  });

  it('applies correct range for subsequent pages', () => {
    const mockQuery = createMockQuery();
    const pagination = { page: 3, limit: 10, offset: 20 };

    applyPagination(mockQuery, pagination);

    expect(mockQuery.range).toHaveBeenCalledWith(20, 29);
  });

  it('handles single item limit', () => {
    const mockQuery = createMockQuery();
    const pagination = { page: 5, limit: 1, offset: 4 };

    applyPagination(mockQuery, pagination);

    expect(mockQuery.range).toHaveBeenCalledWith(4, 4);
  });

  it('returns the query for chaining', () => {
    const mockQuery = createMockQuery();
    const pagination = { page: 1, limit: 20, offset: 0 };

    const result = applyPagination(mockQuery, pagination);

    expect(result).toBe(mockQuery);
  });
});
