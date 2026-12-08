/**
 * API Response Types
 *
 * Shared TypeScript types for API responses.
 * These types can be imported by both backend and frontend code.
 *
 * @module lib/api/types
 */

// Re-export core response types from responses.ts
export type {
  ApiSuccessResponse,
  ApiErrorResponse,
  ApiResponse,
  ApiError,
  ErrorContext,
} from './responses';

// Re-export ErrorCodes constant
export { ErrorCodes, type ErrorCode } from './responses';

// =============================================================================
// Pagination Types
// =============================================================================

// Re-export pagination types from the centralized pagination module
export type { PaginationMeta, PaginationParams, PaginationConfig } from './pagination';

// Re-export paginated response type from responses
export type { PaginatedApiResponse } from './responses';

/**
 * Generic paginated response structure (for custom implementations)
 * @deprecated Use PaginatedApiResponse from responses.ts instead
 */
export interface PaginatedResponse<T> {
  success: true;
  data: T[];
  meta: {
    pagination: {
      page: number;
      limit: number;
      offset: number;
      total: number;
      totalPages: number;
      hasMore: boolean;
    };
  };
}

// =============================================================================
// Common Entity Response Types
// =============================================================================

/**
 * Standard book response structure
 */
export interface BookResponse {
  id: string;
  title: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  worldId?: string;
  isActive: boolean;
  version: number;
}

/**
 * User quota information
 */
export interface QuotaResponse {
  credits: number;
  tier: string;
  resetAt?: string;
}

/**
 * Credit tier information
 */
export interface TierResponse {
  id: string;
  name: string;
  credits: number;
  price: number;
  currency: string;
}

/**
 * Checkout session response
 */
export interface CheckoutResponse {
  checkoutUrl: string;
  sessionId: string;
}

// =============================================================================
// Error Detail Types
// =============================================================================

/**
 * Validation error issue structure
 */
export interface ValidationIssue {
  /** Field path (e.g., 'user.email' or 'items.0.name') */
  field: string;
  /** Human-readable error message */
  message: string;
  /** Zod error code */
  code?: string;
}

/**
 * Validation error details
 */
export interface ValidationErrorDetails {
  issues: ValidationIssue[];
}

// =============================================================================
// API Error Codes Enum (for frontend type checking)
// =============================================================================

/**
 * All possible API error codes as a const object
 * Use for type-safe error handling in frontend
 */
export const API_ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_REQUEST: 'INVALID_REQUEST',
  CONFLICT: 'CONFLICT',
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

// =============================================================================
// Type Guards
// =============================================================================

/**
 * Type guard to check if a response is successful
 */
export function isSuccessResponse<T>(
  response: { success: boolean; data?: T }
): response is { success: true; data: T } {
  return response.success === true && 'data' in response;
}

/**
 * Type guard to check if a response is an error
 */
export function isErrorResponse(
  response: { success: boolean; error?: unknown }
): response is { success: false; error: { code: string; message: string } } {
  return response.success === false && 'error' in response;
}
