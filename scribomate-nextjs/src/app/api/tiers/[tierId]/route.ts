/**
 * Tier by ID API
 *
 * GET /api/tiers/[tierId]
 * Get specific tier by ID/name.
 */

import { NextRequest } from 'next/server';
import { tierService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { successResponse, errors } from '@/lib/api';

interface RouteParams {
  params: Promise<{ tierId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { tierId } = await params;

    if (!tierId || typeof tierId !== 'string') {
      return errors.validation('Tier ID must be provided and must be a string');
    }

    const tier = await tierService.getTierByName(tierId);

    if (!tier) {
      return errors.notFound(`Tier "${tierId}"`);
    }

    logger.debug('Fetched tier by ID', {
      context: 'api/tiers/[tierId].GET',
      metadata: { tierId },
    });

    return successResponse(tier);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Failed to fetch tier by ID', {
      context: 'api/tiers/[tierId].GET',
      error: errorMessage,
    });

    return errors.internal('Failed to fetch tier');
  }
}
