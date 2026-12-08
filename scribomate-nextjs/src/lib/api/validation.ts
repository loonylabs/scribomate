/**
 * Shared Validation Utilities for API Routes
 *
 * Provides consistent validation helpers across all API routes.
 *
 * @module lib/api/validation
 */

import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { errors, handleAPIError } from './responses';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';

const VALID_LANGUAGES: Locale[] = ['de', 'en'];

// =============================================================================
// Zod Validation Helper
// =============================================================================

/**
 * Result type for validateBody function
 */
export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; response: NextResponse };

/**
 * Validates request body against a Zod schema
 *
 * Returns either parsed data or a NextResponse error.
 * Use in API routes for consistent validation.
 *
 * @param body - The request body to validate
 * @param schema - Zod schema to validate against
 *
 * @example
 * ```typescript
 * import { validateBody } from '@/lib/api/validation';
 * import { checkoutSchema } from '@/lib/api/schemas';
 *
 * export async function POST(request: Request) {
 *   const body = await request.json();
 *   const validation = validateBody(body, checkoutSchema);
 *
 *   if (!validation.success) {
 *     return validation.response;
 *   }
 *
 *   const { packageId, couponCode } = validation.data;
 *   // ... typed and validated
 * }
 * ```
 */
export function validateBody<T extends z.ZodSchema>(
  body: unknown,
  schema: T
): ValidationResult<z.infer<T>> {
  const result = schema.safeParse(body);

  if (!result.success) {
    // Log validation errors for debugging
    const issues = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    }));
    logger.error('Validation failed', { context: 'validateBody', metadata: { issues } });

    return {
      success: false,
      response: errors.validation('Invalid request data', { issues }),
    };
  }

  return { success: true, data: result.data };
}

// =============================================================================
// Legacy Validation Helpers (kept for backward compatibility)
// =============================================================================

/**
 * Resolves and validates book language
 * @param bodyLanguage Language from request body
 * @param fallbackLanguage Language from scribomateBookData
 * @returns Valid locale ('de' or 'en')
 */
export function resolveBookLanguage(
  bodyLanguage?: string,
  fallbackLanguage?: string
): Locale {
  if (bodyLanguage && VALID_LANGUAGES.includes(bodyLanguage as Locale)) {
    return bodyLanguage as Locale;
  }
  if (fallbackLanguage && VALID_LANGUAGES.includes(fallbackLanguage as Locale)) {
    return fallbackLanguage as Locale;
  }
  return 'de';
}

/**
 * Extracts bookId from various locations in request body
 */
export function extractBookId(scribomateBookData?: {
  book?: { id?: string };
  bookId?: string;
}): string | undefined {
  return scribomateBookData?.book?.id || scribomateBookData?.bookId;
}

/**
 * Validates that a required string field is present
 */
export function validateRequiredString(
  value: unknown,
  fieldName: string
): { valid: true; value: string } | { valid: false; error: string } {
  if (!value || typeof value !== 'string') {
    return {
      valid: false,
      error: `${fieldName} is required and must be a string.`,
    };
  }
  return { valid: true, value };
}

/**
 * Validates that a required field is present (any type)
 */
export function validateRequired(
  value: unknown,
  fieldName: string
): { valid: true; value: typeof value } | { valid: false; error: string } {
  if (value === undefined || value === null) {
    return {
      valid: false,
      error: `${fieldName} is required.`,
    };
  }
  return { valid: true, value };
}

// =============================================================================
// Route Wrapper with Validation
// =============================================================================

/**
 * Context passed to validated route handlers
 */
export interface ValidatedRouteContext<T> {
  /** Validated and typed request body */
  body: T;
  /** Original request object */
  request: NextRequest;
  /** URL parameters (for dynamic routes) */
  params?: Record<string, string>;
}

/**
 * Handler function signature for validated routes
 */
export type ValidatedRouteHandler<T> = (
  context: ValidatedRouteContext<T>
) => Promise<NextResponse>;

/**
 * Creates a route handler with automatic Zod validation
 *
 * Wraps a route handler to automatically:
 * 1. Parse the request JSON body
 * 2. Validate against the provided Zod schema
 * 3. Return standardized validation errors on failure
 * 4. Pass validated, typed data to the handler on success
 *
 * @param schema - Zod schema to validate the request body
 * @param handler - Route handler that receives validated data
 *
 * @example
 * ```typescript
 * import { withValidation } from '@/lib/api/validation';
 * import { purchaseInitiateSchema } from '@/lib/api/schemas';
 *
 * export const POST = withValidation(
 *   purchaseInitiateSchema,
 *   async ({ body, request }) => {
 *     // body is fully typed as z.infer<typeof purchaseInitiateSchema>
 *     const { packageId, couponCode } = body;
 *     // ... handle request
 *     return successResponse({ ... });
 *   }
 * );
 * ```
 */
export function withValidation<T extends z.ZodSchema>(
  schema: T,
  handler: ValidatedRouteHandler<z.infer<T>>
) {
  // Note on the `context: { params: Promise<...> }` signature:
  // Next.js 16's generated route-type-check (in .next/types/app/.../route.ts)
  // requires dynamic-route handlers to accept a SECOND argument shaped
  // exactly `{ params: Promise<Record<string, string>> }` — neither the
  // outer context nor the params field may be optional. A wider signature
  // (`context?: { params?: ... }`) fails type-check on dynamic routes.
  //
  // At runtime Next still calls non-dynamic-route handlers with NO second
  // argument, so we use `context?.params` with optional-chaining for
  // defensive resolution — this satisfies both the type-check and the
  // runtime contract.
  return async function (
    request: NextRequest,
    context: { params: Promise<Record<string, string>> }
  ): Promise<NextResponse> {
    try {
      // Parse JSON body
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return errors.validation('Invalid JSON in request body');
      }

      // Validate against schema
      const validation = validateBody(body, schema);
      if (!validation.success) {
        return validation.response;
      }

      // Resolve params if present (Next.js 15+ async params). Optional-chain
      // here is intentional — see signature comment above.
      const resolvedParams = await context?.params;

      // Call handler with validated data
      return await handler({
        body: validation.data,
        request,
        params: resolvedParams,
      });
    } catch (error) {
      // Use handleAPIError to properly route AuthenticationError → 401, QuotaExceededError → 402
      return handleAPIError(error, {
        routeName: 'withValidation',
        apiPath: request.url,
      });
    }
  };
}
