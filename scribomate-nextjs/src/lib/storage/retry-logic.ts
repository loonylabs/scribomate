// src/lib/storage/retry-logic.ts

import { StorageAdapterError } from './errors';
import { logger } from '@/lib/logging';

/**
 * Retry configuration
 */
interface RetryConfig {
  maxRetries: number;
  initialDelay: number; // ms
  maxDelay: number; // ms
  backoffMultiplier: number;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelay: 1000, // 1s
  maxDelay: 10000, // 10s
  backoffMultiplier: 2,
};

/**
 * Check if error is retryable
 *
 * @param error - StorageAdapterError
 * @returns true if error should be retried
 */
function isRetryableError(error: StorageAdapterError): boolean {
  // Retry on network errors or token expiry (refresh handled by tokenHelpers)
  return error.code === 'NETWORK_ERROR' || error.code === 'AUTH_EXPIRED';
}

/**
 * Calculate delay for exponential backoff
 *
 * @param attempt - Current attempt number (0-indexed)
 * @param config - Retry configuration
 * @returns Delay in milliseconds
 */
function calculateDelay(attempt: number, config: RetryConfig): number {
  const delay = config.initialDelay * Math.pow(config.backoffMultiplier, attempt);
  return Math.min(delay, config.maxDelay);
}

/**
 * Execute function with automatic retry on transient errors
 *
 * Retries on NETWORK_ERROR and AUTH_EXPIRED (token refresh handled by tokenHelpers).
 * Does NOT retry on QUOTA_EXCEEDED, AUTH_REQUIRED, INVALID_FILE (permanent errors).
 *
 * @param fn - Async function to execute
 * @param context - Context for logging (e.g. "TTI Image Upload")
 * @param config - Retry configuration (optional)
 * @param beforeRetry - Optional callback invoked before each retry attempt.
 *   Use this to refresh tokens or update state before the next attempt.
 *   Called with the error that triggered the retry and the attempt number.
 * @returns Result of function
 * @throws Last error if all retries failed
 *
 * @example
 * const result = await withRetry(
 *   () => adapter.uploadFile(file, options),
 *   'TTI Image Upload',
 *   {},
 *   async (error) => {
 *     if (error instanceof StorageAdapterError && error.code === 'AUTH_EXPIRED') {
 *       // Refresh token before next attempt
 *     }
 *   }
 * );
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  context: string,
  config: Partial<RetryConfig> = {},
  beforeRetry?: (error: Error, attempt: number) => Promise<void>
): Promise<T> {
  const finalConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= finalConfig.maxRetries; attempt++) {
    try {
      logger.debug(`[RetryLogic] Attempt ${attempt + 1}/${finalConfig.maxRetries + 1}`, {
        context: 'RetryLogic',
        metadata: { context, attempt },
      });

      const result = await fn();

      if (attempt > 0) {
        logger.info('[RetryLogic] Retry succeeded', {
          context: 'RetryLogic',
          metadata: { context, attempt },
        });
      }

      return result;
    } catch (error) {
      lastError = error as Error;

      // Check if error is retryable
      if (error instanceof StorageAdapterError && !isRetryableError(error)) {
        logger.error('[RetryLogic] Non-retryable error', {
          context: 'RetryLogic',
          metadata: { context, errorCode: error.code },
        });
        throw error;
      }

      // Last attempt failed
      if (attempt === finalConfig.maxRetries) {
        logger.error('[RetryLogic] All retries exhausted', {
          context: 'RetryLogic',
          metadata: { context, attempts: attempt + 1 },
          error: String(error),
        });
        throw error;
      }

      // Call beforeRetry hook (e.g. to refresh auth tokens)
      if (beforeRetry) {
        try {
          await beforeRetry(lastError, attempt);
        } catch (hookError) {
          logger.warn('[RetryLogic] beforeRetry hook failed', {
            context: 'RetryLogic',
            metadata: { context, attempt },
            error: String(hookError),
          });
        }
      }

      // Wait before next retry
      const delay = calculateDelay(attempt, finalConfig);

      logger.warn('[RetryLogic] Retrying after delay', {
        context: 'RetryLogic',
        metadata: { context, attempt, delayMs: delay },
      });

      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  // Should never reach here, but TypeScript needs it
  throw lastError || new Error('Retry logic failed unexpectedly');
}
