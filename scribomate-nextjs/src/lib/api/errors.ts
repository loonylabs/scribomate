/**
 * Shared Error Handling Utilities for API Routes
 *
 * @deprecated This module is deprecated. Import from '@/lib/api/responses' instead.
 *
 * This file is kept for backwards compatibility. All exports are re-exported
 * from the new centralized responses module.
 *
 * Migration:
 * ```typescript
 * // Before
 * import { handleAPIError, validationError, successResponse } from '@/lib/api/errors';
 *
 * // After
 * import { handleAPIError, errors, successResponse } from '@/lib/api/responses';
 * // or
 * import { handleAPIError, errors, successResponse } from '@/lib/api';
 * ```
 */

// Re-export everything from the new responses module
export {
  // Response builders
  successResponse,
  errorResponse,
  validationError,

  // Error factory
  errors,

  // Error handler
  handleAPIError,

  // Types
  type ApiError,
  type ApiSuccessResponse,
  type ApiErrorResponse,
  type ApiResponse,
  type ErrorContext,
  type ErrorCode,

  // Constants
  ErrorCodes,
} from './responses';
