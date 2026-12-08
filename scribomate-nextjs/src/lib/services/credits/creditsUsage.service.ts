// src/services/credits/creditsUsage.service.ts
import { apiClient } from '../api.client';
import { logger } from '@/lib/logging';

/**
 * Custom error for credits fetch failures
 */
export class CreditsFetchError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'CreditsFetchError';
  }
}

/**
 * Fetches aggregate credits usage per book for the current user.
 *
 * @returns Map of book IDs to total credits used
 * @throws {CreditsFetchError} If the API request fails
 *
 * @example
 * try {
 *   const credits = await fetchCreditsByBook();
 *   console.log(credits); // { "book-uuid": 1250 }
 * } catch (error) {
 *   if (error instanceof CreditsFetchError) {
 *     // Handle error in UI
 *   }
 * }
 */
export async function fetchCreditsByBook(): Promise<Record<string, number>> {
  try {
    const response = await apiClient.get<Record<string, number>>('/api/usage/credits/by-book');
    return response;
  } catch (error) {
    logger.error('Failed to fetch credits by book', { context: 'CreditsService', error: String(error) });
    throw new CreditsFetchError(
      'Failed to load credits data',
      error
    );
  }
}
