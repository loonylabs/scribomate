/**
 * Cron trigger for retrying undelivered order confirmations.
 *
 * POST /api/system/order-confirmations/retry
 * Auth: `Authorization: Bearer <EMAIL_RETRY_CRON_SECRET>` — same shape as the
 * backup trigger, deliberately a separate secret so one leaking does not hand
 * over the other.
 *
 * Scheduled externally at cron-job.org, alongside the backup job. The sweep is
 * idempotent and bounded, so an extra run costs nothing and a missed run only
 * delays a retry by one interval.
 */

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logging';
import { retryPendingConfirmations } from '@/lib/email/retryPendingConfirmations';

const CONTEXT = 'api/system/order-confirmations/retry.POST';

export async function POST(request: NextRequest) {
  const secret = process.env.EMAIL_RETRY_CRON_SECRET;

  if (!secret) {
    // Refusing is the safe default, but a silently disabled retry is the very
    // failure this endpoint exists to prevent — so it says so where it will be
    // seen, rather than only returning 401.
    logger.error('Confirmation retry is disabled — EMAIL_RETRY_CRON_SECRET is not set', {
      context: CONTEXT,
    });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await retryPendingConfirmations();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Confirmation retry sweep failed', { context: CONTEXT, error: message });
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
