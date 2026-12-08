/**
 * Compliance-related Zod Schemas
 *
 * Schemas for legal compliance endpoints (TOS, GDPR, etc.).
 *
 * @module lib/api/schemas/compliance
 */

import { z } from 'zod';

// =============================================================================
// TOS Accept Schema
// =============================================================================

/**
 * Schema for POST /api/compliance/tos/accept
 *
 * Legal-critical endpoint.
 * Note: The TOS version is determined server-side (CURRENT_TOS_VERSION constant),
 * so no input validation is needed for the version.
 *
 * This endpoint currently doesn't require a request body, but we define
 * an empty schema for consistency and future extensibility.
 */
export const tosAcceptSchema = z
  .object({
    /**
     * Optional: Client-provided TOS version
     * Server will use CURRENT_TOS_VERSION, but client can send for verification
     */
    version: z.string().min(1).optional(),

    /**
     * Optional: Acceptance method override
     * Default is 'checkbox' (set server-side)
     */
    acceptanceMethod: z.enum(['checkbox', 'click', 'scroll']).optional(),
  })
  .optional()
  .default({});

export type TosAcceptInput = z.infer<typeof tosAcceptSchema>;
