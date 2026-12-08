/**
 * Centralized API Response Utilities
 *
 * This module provides a unified, type-safe API for creating consistent
 * HTTP responses across all API routes.
 *
 * ## Response Format
 *
 * All API responses follow this structure:
 *
 * Success: `{ success: true, data: T, meta?: Record<string, unknown> }`
 * Error:   `{ success: false, error: { code: string, message: string, details?: Record<string, unknown> } }`
 *
 * ## Usage
 *
 * ```typescript
 * import { successResponse, errors } from '@/lib/api/responses';
 *
 * // Success response
 * return successResponse({ user: { id: '123', name: 'John' } });
 *
 * // Error responses
 * return errors.unauthorized();
 * return errors.validation('Email is required', { field: 'email' });
 * return errors.notFound('Book');
 * ```
 *
 * @module lib/api/responses
 */

import { NextResponse } from 'next/server';
import { logger } from '@/lib/logging';
import { QuotaExceededError } from '@/lib/quota/errors';
import { AuthenticationError, ModelAccessError } from './auth';
import { createPaginationMeta, type PaginationParams, type PaginationMeta } from './pagination';

// =============================================================================
// Types
// =============================================================================

/**
 * Structured error object for API responses
 */
export interface ApiError {
  /** Machine-readable error code (e.g., 'UNAUTHORIZED', 'VALIDATION_ERROR') */
  code: string;
  /** Human-readable error message */
  message: string;
  /** Additional error details (optional) */
  details?: Record<string, unknown>;
}

/**
 * Successful API response structure
 */
export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  /** Optional metadata (e.g., pagination info) */
  meta?: Record<string, unknown>;
}

/**
 * Error API response structure
 */
export interface ApiErrorResponse {
  success: false;
  error: ApiError;
}

/**
 * Union type for all API responses
 */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/**
 * Context for error logging
 */
export interface ErrorContext {
  /** Route name for logging (e.g., 'books', 'users/quota') */
  routeName: string;
  /** Full API path (e.g., 'api/books.GET') */
  apiPath: string;
  /** User ID if authenticated */
  userId?: string;
  /** Response time in milliseconds */
  responseTimeMs?: number;
}

// =============================================================================
// Error Codes
// =============================================================================

/**
 * Standard error codes used across the API
 */
export const ErrorCodes = {
  // Authentication & Authorization
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  GDRIVE_RECONNECT_REQUIRED: 'GDRIVE_RECONNECT_REQUIRED',

  // Resource errors
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',

  // Validation errors
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_REQUEST: 'INVALID_REQUEST',

  // Business logic errors
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',

  // Server errors
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

// =============================================================================
// Response Builders
// =============================================================================

/**
 * Creates a successful API response
 *
 * @param data - The response data
 * @param meta - Optional metadata (e.g., pagination)
 * @param status - HTTP status code (default: 200)
 *
 * @example
 * // Simple response
 * return successResponse({ books: [...] });
 *
 * // With metadata
 * return successResponse(items, { page: 1, total: 100 });
 *
 * // With custom status
 * return successResponse(newResource, undefined, 201);
 */
export function successResponse<T>(
  data: T,
  meta?: Record<string, unknown>,
  status: number = 200
): NextResponse<ApiSuccessResponse<T>> {
  const body: ApiSuccessResponse<T> = {
    success: true,
    data,
    ...(meta && { meta }),
  };

  return NextResponse.json(body, { status });
}

/**
 * Paginated API success response
 */
export interface PaginatedApiResponse<T> {
  success: true;
  data: T[];
  meta: {
    pagination: PaginationMeta;
  };
}

/**
 * Creates a paginated API response
 *
 * Automatically calculates pagination metadata from the provided parameters.
 *
 * @param data - Array of items for the current page
 * @param pagination - Pagination parameters used for the query
 * @param total - Total count of items (from database)
 * @param status - HTTP status code (default: 200)
 *
 * @example
 * // In an API route:
 * const pagination = parsePagination(searchParams);
 * const { data: books, count } = await query;
 * return paginatedResponse(books, pagination, count || 0);
 *
 * @example
 * // Response structure:
 * {
 *   "success": true,
 *   "data": [...],
 *   "meta": {
 *     "pagination": {
 *       "page": 1,
 *       "limit": 20,
 *       "offset": 0,
 *       "total": 150,
 *       "totalPages": 8,
 *       "hasMore": true
 *     }
 *   }
 * }
 */
export function paginatedResponse<T>(
  data: T[],
  pagination: PaginationParams,
  total: number,
  status: number = 200
): NextResponse<PaginatedApiResponse<T>> {
  const body: PaginatedApiResponse<T> = {
    success: true,
    data,
    meta: {
      pagination: createPaginationMeta(pagination, total),
    },
  };

  return NextResponse.json(body, { status });
}

/**
 * Creates an error API response
 *
 * @param code - Machine-readable error code
 * @param message - Human-readable error message
 * @param status - HTTP status code
 * @param details - Additional error details
 *
 * @example
 * return errorResponse('CUSTOM_ERROR', 'Something went wrong', 400);
 */
export function errorResponse(
  code: string,
  message: string,
  status: number,
  details?: Record<string, unknown>
): NextResponse<ApiErrorResponse> {
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details && { details }),
    },
  };

  return NextResponse.json(body, { status });
}

// =============================================================================
// Pre-built Error Responses
// =============================================================================

/**
 * Factory object for common error responses
 *
 * Provides consistent error responses for common scenarios.
 *
 * @example
 * // Authentication required
 * if (!user) return errors.unauthorized();
 *
 * // Resource not found
 * if (!book) return errors.notFound('Book');
 *
 * // Validation error
 * if (!email) return errors.validation('Email is required');
 *
 * // Insufficient credits
 * if (credits < cost) return errors.insufficientCredits(credits);
 */
export const errors = {
  /**
   * 401 Unauthorized - Authentication required
   */
  unauthorized: (message = 'Authentication required'): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.UNAUTHORIZED, message, 401),

  /**
   * 403 Forbidden - Insufficient permissions
   */
  forbidden: (message = 'Insufficient permissions'): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.FORBIDDEN, message, 403),

  /**
   * 403 Forbidden - Google Drive reconnection required.
   *
   * Emitted when the user is authenticated (valid Supabase session) but their
   * Google Drive OAuth token is missing, expired/revoked, or lacks the
   * `drive.file` scope — i.e. an export cannot write to Drive. Sets the
   * `X-GDrive-Reconnect: required` response header so the central `apiFetch`
   * wrapper can surface the global reconnect modal without any per-call-site
   * wiring (mirrors the `X-Min-Client-Version` / ForceUpdate mechanism).
   *
   * Returned BEFORE any credit reservation, so blocking costs zero credits.
   */
  gdriveReconnectRequired: (
    message = 'Google Drive reconnection required'
  ): NextResponse<ApiErrorResponse> => {
    const res = errorResponse(ErrorCodes.GDRIVE_RECONNECT_REQUIRED, message, 403);
    res.headers.set('X-GDrive-Reconnect', 'required');
    return res;
  },

  /**
   * 404 Not Found - Resource not found
   *
   * @param resource - Name of the resource (e.g., 'Book', 'User')
   */
  notFound: (resource: string): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.NOT_FOUND, `${resource} not found`, 404),

  /**
   * 400 Bad Request - Validation error
   *
   * @param message - Description of the validation error
   * @param details - Field-level validation details
   */
  validation: (
    message: string,
    details?: Record<string, unknown>
  ): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.VALIDATION_ERROR, message, 400, details),

  /**
   * 400 Bad Request - Invalid request
   *
   * @param message - Description of what's invalid
   */
  invalidRequest: (message: string): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.INVALID_REQUEST, message, 400),

  /**
   * 402 Payment Required - Insufficient credits.
   *
   * Both `creditsRequired` and `creditsRemaining` are MANDATORY — the
   * frontend Insufficient-Credits-Toast needs the required-value to render
   * a meaningful message ("You need X credits, available: Y"). Routes that
   * cannot compute `creditsRequired` (e.g. pre-flight gates without cost
   * estimation) MUST be refactored to know their cost before throwing 402,
   * or they will silently produce a "0 credits" toast.
   *
   * @param creditsRemaining - Number of credits the user currently has
   * @param creditsRequired - Number of credits needed for the operation
   */
  insufficientCredits: (
    creditsRemaining: number,
    creditsRequired: number
  ): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.INSUFFICIENT_CREDITS, 'Not enough credits', 402, {
      creditsRemaining,
      creditsRequired,
    }),

  /**
   * 409 Conflict - Resource conflict
   *
   * @param message - Description of the conflict
   */
  conflict: (message: string): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.CONFLICT, message, 409),

  /**
   * 500 Internal Server Error
   *
   * @param message - Error message (default: 'Internal server error')
   */
  internal: (message = 'Internal server error'): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.INTERNAL_ERROR, message, 500),

  /**
   * 503 Service Unavailable
   *
   * @param message - Service unavailable message
   */
  serviceUnavailable: (
    message = 'Service temporarily unavailable'
  ): NextResponse<ApiErrorResponse> =>
    errorResponse(ErrorCodes.SERVICE_UNAVAILABLE, message, 503),
};

// =============================================================================
// Error Handler (for catch blocks)
// =============================================================================

/**
 * Handles errors in API catch blocks and returns appropriate responses
 *
 * Automatically detects error types and returns the correct HTTP status:
 * - AuthenticationError → 401
 * - QuotaExceededError → 402
 * - Generic errors → 500
 *
 * @param error - The caught error
 * @param context - Logging context
 *
 * @example
 * try {
 *   // ... API logic
 * } catch (error) {
 *   return handleAPIError(error, {
 *     routeName: 'books',
 *     apiPath: 'api/books.GET'
 *   });
 * }
 */
export function handleAPIError(error: unknown, context: ErrorContext): NextResponse {
  const { routeName, apiPath, userId, responseTimeMs } = context;

  // Authentication Error → 401
  if (error instanceof AuthenticationError) {
    logger.warn(`[${routeName}] Missing user authentication`, {
      context: apiPath,
      metadata: { hasUserId: false },
    });
    return errors.unauthorized();
  }

  // Model Access Denied → 403
  if (error instanceof ModelAccessError) {
    logger.warn(`[${routeName}] Model access denied`, {
      context: apiPath,
      metadata: { userId, model: error.modelName },
    });
    return errors.forbidden(error.message);
  }

  // Quota Exceeded → 402
  if (error instanceof QuotaExceededError) {
    logger.warn(`[${routeName}] Quota exceeded`, {
      context: apiPath,
      metadata: {
        userId: error.userId || userId,
        creditsRemaining: error.creditsRemaining,
        creditsRequired: error.creditsRequired,
        responseTimeMs,
      },
    });
    return errors.insufficientCredits(error.creditsRemaining, error.creditsRequired);
  }

  // Generic Error → 500
  const errorMessage = error instanceof Error ? error.message : 'Unknown error';
  logger.error(`[${routeName}] Request failed`, {
    context: apiPath,
    metadata: { error: errorMessage, responseTimeMs },
  });

  // Security: Don't expose internal error details in production (F-002)
  // Full error is logged above for debugging
  const isProduction = process.env.NODE_ENV === 'production';
  return errors.internal(isProduction ? undefined : errorMessage);
}

/**
 * Creates a validation error response (400)
 *
 * @deprecated Use `errors.validation()` instead
 */
export function validationError(message: string): NextResponse {
  return errors.validation(message);
}
