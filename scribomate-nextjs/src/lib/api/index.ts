/**
 * Shared API Utilities
 *
 * Re-exports all API utilities for convenient imports.
 *
 * @example
 * import { requireAuth, handleAPIError, resolveBookLanguage } from '@/lib/api';
 */

export { requireAuth, requireAuthWithClient, getOptionalAuth, AuthenticationError, ModelAccessError } from './auth';
export type { AuthenticatedUser, AuthResult } from './auth';

export { validateModelAccess } from './validateModelAccess';

// Response utilities (from centralized responses module)
export {
  successResponse,
  paginatedResponse,
  errorResponse,
  validationError,
  errors,
  handleAPIError,
  ErrorCodes,
} from './responses';
export type {
  ApiError,
  ApiSuccessResponse,
  ApiErrorResponse,
  ApiResponse,
  PaginatedApiResponse,
  ErrorContext,
  ErrorCode,
} from './responses';

// Pagination utilities
export {
  parsePagination,
  createPaginationMeta,
  paginationMeta,
  applyPagination,
  getPaginationRange,
  validatePaginationParams,
} from './pagination';
export type {
  PaginationParams,
  PaginationMeta,
  PaginationConfig,
} from './pagination';

export {
  resolveBookLanguage,
  extractBookId,
  validateRequiredString,
  validateRequired,
  validateBody,
  withValidation,
} from './validation';
export type {
  ValidationResult,
  ValidatedRouteContext,
  ValidatedRouteHandler,
} from './validation';

// API Response Types (for frontend use)
export {
  API_ERROR_CODES,
  isSuccessResponse,
  isErrorResponse,
} from './types';
export type {
  // Note: PaginationMeta is exported from ./pagination (canonical source)
  PaginatedResponse,
  BookResponse,
  QuotaResponse,
  TierResponse,
  CheckoutResponse,
  ValidationIssue,
  ValidationErrorDetails,
  ApiErrorCode,
} from './types';
