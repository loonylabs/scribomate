/**
 * Cache-hit short-circuit helper for `/initiate` `preValidate` hooks (R91).
 *
 * When a route's input maps to an existing, still-valid result (e.g.
 * whiteboard blurb whose stored `conversationCount` matches the current
 * session state), the worker would do redundant LLM work and charge the
 * user a second time. Instead the route's `preValidate` returns a
 * `short-circuit` outcome with the body produced by `buildCachedShortCircuit`.
 *
 * The body is a `JobInitiateCachedResponse` — `postViaJobPipeline` detects
 * the `cached: true` discriminator and resolves immediately without
 * subscribing to Realtime. No job row is created, no credits are reserved
 * or charged.
 */

import type { JobInitiateCachedResponse, PreValidateOutcome } from './types';

/**
 * Build a `preValidate` short-circuit outcome carrying `data` as the cached
 * result_data. Use this from a `preValidate` hook when you've detected a
 * valid cached result and want to skip the LLM call entirely.
 *
 * @param data The result payload (matches the route's `TResult` shape — same
 *             object that `executeLLMCall` would return as `result.data` and
 *             that `domainPersistence` would return).
 */
export function buildCachedShortCircuit<T>(data: T): PreValidateOutcome {
  const body: JobInitiateCachedResponse<T> = {
    success: true,
    cached: true,
    data,
    estimatedCredits: 0,
    quotaInfo: { creditsUsed: 0, costDollars: 0 },
  };
  return {
    kind: 'short-circuit',
    status: 200,
    body: body as unknown as Record<string, unknown>,
  };
}
