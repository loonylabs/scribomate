/**
 * Shared retry logic with exponential backoff.
 *
 * Extracted from AgentRunner.executePhase() for reuse across
 * individual pipeline runners.
 *
 * @since Pipeline Split v1.0
 */

import { logger } from '@/lib/logging';

export interface RetryOptions {
  /** Maximum retry attempts (default: 3) */
  maxRetries: number;
  /** Label for logging (e.g., 'illustration') */
  label: string;
  /** Optional callback for non-fatal warnings */
  onWarning?: (msg: string) => void;
}

export interface RetryResult<T> {
  result: T;
  retryAttempts: number;
}

/**
 * Execute a function with retry logic and exponential backoff.
 * Backoff: 1s × 2^attempt (1s, 2s, 4s, ...).
 */
export async function executeWithRetry<T>(
  fn: () => Promise<T>,
  opts: RetryOptions
): Promise<RetryResult<T>> {
  for (let attempt = 1; attempt <= opts.maxRetries; attempt++) {
    try {
      const result = await fn();
      return { result, retryAttempts: attempt - 1 };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';

      if (attempt < opts.maxRetries) {
        const backoffMs = 1000 * Math.pow(2, attempt - 1);
        logger.warn(
          `[Agent] '${opts.label}' attempt ${attempt}/${opts.maxRetries} failed, ` +
          `retrying in ${backoffMs}ms: ${errorMsg}`,
          { context: 'agent' }
        );
        opts.onWarning?.(`'${opts.label}' attempt ${attempt} failed: ${errorMsg}`);
        await sleep(backoffMs);
      } else {
        logger.error(
          `[Agent] '${opts.label}' failed after ${opts.maxRetries} attempts: ${errorMsg}`,
          { context: 'agent' }
        );
        throw error;
      }
    }
  }

  // Unreachable — TypeScript needs this
  throw new Error('Unreachable: retry loop exited without return');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
