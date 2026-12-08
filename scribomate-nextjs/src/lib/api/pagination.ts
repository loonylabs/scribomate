/**
 * Pagination Utilities
 *
 * Provides consistent pagination handling across all list API endpoints.
 * Supports both page-based (page=2) and offset-based (offset=20) approaches.
 *
 * @module lib/api/pagination
 */

// =============================================================================
// Types
// =============================================================================

/**
 * Parsed pagination parameters for database queries
 */
export interface PaginationParams {
  /** Current page number (1-indexed) */
  page: number;
  /** Items per page */
  limit: number;
  /** Offset for database query (calculated from page/limit or direct offset) */
  offset: number;
}

/**
 * Pagination metadata for API responses
 * Includes both page-based and offset-based info for maximum flexibility
 */
export interface PaginationMeta {
  /** Current page number (1-indexed) */
  page: number;
  /** Items per page */
  limit: number;
  /** Current offset position */
  offset: number;
  /** Total number of items */
  total: number;
  /** Total number of pages */
  totalPages: number;
  /** Whether there are more items after current page */
  hasMore: boolean;
}

/**
 * Configuration options for pagination parsing
 */
export interface PaginationConfig {
  /** Default items per page (default: 20) */
  defaultLimit?: number;
  /** Maximum allowed items per page (default: 100) */
  maxLimit?: number;
  /** Minimum allowed items per page (default: 1) */
  minLimit?: number;
}

// =============================================================================
// Constants
// =============================================================================

const DEFAULT_CONFIG: Required<PaginationConfig> = {
  defaultLimit: 20,
  maxLimit: 100,
  minLimit: 1,
};

// =============================================================================
// Parsing Functions
// =============================================================================

/**
 * Parses pagination parameters from URL search params
 *
 * Supports both page-based and offset-based pagination:
 * - `?page=2&limit=20` → offset calculated as (page-1) * limit
 * - `?offset=20&limit=20` → page calculated as floor(offset/limit) + 1
 *
 * If both page and offset are provided, page takes precedence.
 *
 * @param searchParams - URL search parameters
 * @param config - Optional pagination configuration
 * @returns Parsed pagination parameters
 *
 * @example
 * // Page-based
 * const params = parsePagination(new URLSearchParams('page=2&limit=10'));
 * // → { page: 2, limit: 10, offset: 10 }
 *
 * @example
 * // Offset-based
 * const params = parsePagination(new URLSearchParams('offset=30&limit=10'));
 * // → { page: 4, limit: 10, offset: 30 }
 *
 * @example
 * // With custom config
 * const params = parsePagination(searchParams, { defaultLimit: 50, maxLimit: 200 });
 */
export function parsePagination(
  searchParams: URLSearchParams,
  config: PaginationConfig = {}
): PaginationParams {
  const { defaultLimit, maxLimit, minLimit } = { ...DEFAULT_CONFIG, ...config };

  // Parse and validate limit
  const requestedLimit = parseInt(searchParams.get('limit') || String(defaultLimit), 10);
  const limit = Math.min(maxLimit, Math.max(minLimit, isNaN(requestedLimit) ? defaultLimit : requestedLimit));

  // Check for page parameter first (takes precedence)
  const pageParam = searchParams.get('page');
  const offsetParam = searchParams.get('offset');

  let page: number;
  let offset: number;

  if (pageParam !== null) {
    // Page-based: calculate offset from page
    const requestedPage = parseInt(pageParam, 10);
    page = Math.max(1, isNaN(requestedPage) ? 1 : requestedPage);
    offset = (page - 1) * limit;
  } else if (offsetParam !== null) {
    // Offset-based: calculate page from offset
    const requestedOffset = parseInt(offsetParam, 10);
    offset = Math.max(0, isNaN(requestedOffset) ? 0 : requestedOffset);
    page = Math.floor(offset / limit) + 1;
  } else {
    // Default: first page
    page = 1;
    offset = 0;
  }

  return { page, limit, offset };
}

// =============================================================================
// Metadata Functions
// =============================================================================

/**
 * Creates pagination metadata for API responses
 *
 * @param params - The pagination parameters used for the query
 * @param total - Total count of items (from database)
 * @returns Pagination metadata object
 *
 * @example
 * const meta = createPaginationMeta({ page: 2, limit: 20, offset: 20 }, 150);
 * // → { page: 2, limit: 20, offset: 20, total: 150, totalPages: 8, hasMore: true }
 */
export function createPaginationMeta(
  params: PaginationParams,
  total: number
): PaginationMeta {
  const { page, limit, offset } = params;
  const totalPages = Math.ceil(total / limit) || 1; // At least 1 page even if empty
  const hasMore = page < totalPages;

  return {
    page,
    limit,
    offset,
    total,
    totalPages,
    hasMore,
  };
}

/**
 * Legacy function name for backwards compatibility
 * @deprecated Use createPaginationMeta instead
 */
export const paginationMeta = createPaginationMeta;

// =============================================================================
// Supabase Integration
// =============================================================================

/**
 * Type for Supabase query builder with range method
 */
interface SupabaseQueryWithRange {
  range: (from: number, to: number) => this;
}

/**
 * Applies pagination to a Supabase query using range()
 *
 * @param query - Supabase query builder
 * @param params - Pagination parameters
 * @returns Query with range applied
 *
 * @example
 * let query = supabase.from('books').select('*').eq('user_id', userId);
 * query = applyPagination(query, pagination);
 * const { data } = await query;
 */
export function applyPagination<T extends SupabaseQueryWithRange>(
  query: T,
  { offset, limit }: PaginationParams
): T {
  return query.range(offset, offset + limit - 1) as T;
}

// =============================================================================
// Utility Functions
// =============================================================================

/**
 * Calculates the range indices for Supabase queries
 *
 * Useful when you need the raw indices without modifying a query.
 *
 * @param params - Pagination parameters
 * @returns Object with from and to indices (inclusive)
 *
 * @example
 * const { from, to } = getPaginationRange({ page: 2, limit: 20, offset: 20 });
 * // → { from: 20, to: 39 }
 */
export function getPaginationRange(params: PaginationParams): { from: number; to: number } {
  const { offset, limit } = params;
  return {
    from: offset,
    to: offset + limit - 1,
  };
}

/**
 * Validates pagination parameters
 *
 * @param params - Parameters to validate
 * @returns Array of validation errors (empty if valid)
 */
export function validatePaginationParams(params: PaginationParams): string[] {
  const errors: string[] = [];

  if (params.page < 1) {
    errors.push('Page must be at least 1');
  }
  if (params.limit < 1) {
    errors.push('Limit must be at least 1');
  }
  if (params.offset < 0) {
    errors.push('Offset cannot be negative');
  }
  if (params.offset !== (params.page - 1) * params.limit) {
    errors.push('Offset does not match page and limit');
  }

  return errors;
}
