/**
 * Tiers API
 *
 * GET /api/tiers
 * Get all available tiers sorted by price.
 */

import { tierService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { successResponse, errors } from '@/lib/api';

export async function GET() {
  try {
    const tiers = await tierService.getAllTiers();

    logger.debug('Fetched all tiers successfully', {
      context: 'api/tiers.GET',
      metadata: { tierCount: tiers.length },
    });

    return successResponse(tiers);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Failed to fetch tiers', {
      context: 'api/tiers.GET',
      error: errorMessage,
    });

    return errors.internal('Failed to fetch tiers');
  }
}
