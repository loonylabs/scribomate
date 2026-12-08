/**
 * Quota-related Error types.
 *
 * `QuotaExceededError` is still thrown by `checkUserQuota` (used in
 * pre-flight gates outside the LLM-Job pipeline — e.g. agent-quota-check
 * routes) and routed to HTTP 402 by `handleAPIError` in
 * `src/lib/api/responses.ts`.
 *
 * Originally lived in `with-quota.ts`; moved to its own file in the
 * R42-Closure-Sweep when the legacy quota wrapper was deleted.
 */

export class QuotaExceededError extends Error {
  constructor(
    public userId: string,
    public creditsRemaining: number,
    public creditsRequired: number,
    message?: string,
  ) {
    super(message || `Insufficient credits. Required: ${creditsRequired}, Remaining: ${creditsRemaining}`);
    this.name = 'QuotaExceededError';
  }
}
