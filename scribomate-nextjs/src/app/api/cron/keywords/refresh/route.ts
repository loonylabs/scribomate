/**
 * POST /api/cron/keywords/refresh
 *
 * Cron-triggered refresh of stale rows in `seo_keyword_signals`.
 *
 * Authentication is NOT a user session — this endpoint is meant to be
 * hit by scheduled jobs (cron-job.org, etc.) and by admin tooling. Caller
 * must send the `CRON_SECRET` via either `x-cron-secret` or
 * `Authorization: Bearer` header (see verifyCronSecret). Any other request
 * returns 401.
 *
 * On success: returns `{ runId, processed, failed, durationMs, status, timedOut }`.
 * On concurrent run: returns 409 `{ error: "Another run is in progress" }`.
 */

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logging';
import { runRefresh, ConcurrentRunError } from '@/lib/keyword-intelligence/refreshService';
import { verifyCronSecret } from '@/lib/api/cron-auth';
import { z } from 'zod';

const bodySchema = z.object({
  /** Max keywords to process this invocation (1-500). */
  limit: z.number().int().min(1).max(500).optional(),
  /** Override stale threshold in hours (useful for smoke tests). */
  staleHours: z.number().int().min(0).max(720).optional(),
  /** Treat as manual-admin run instead of cron. Defaults to 'cron'. */
  trigger: z.enum(['cron', 'manual']).optional(),
});

export async function POST(request: NextRequest) {
  // --- Auth via shared cron secret (Authorization: Bearer OR x-cron-secret) ---
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // --- Parse body (all fields optional) ---------------------------
  const rawBody = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid request body', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // --- Run the refresh --------------------------------------------
  try {
    const summary = await runRefresh({
      trigger: parsed.data.trigger ?? 'cron',
      limit: parsed.data.limit,
      staleHours: parsed.data.staleHours,
    });

    logger.info('[refresh-route] refresh completed', {
      context: 'api/cron/keywords/refresh',
      metadata: { ...summary },
    });

    return NextResponse.json(summary);
  } catch (err) {
    if (err instanceof ConcurrentRunError) {
      return NextResponse.json(
        { error: 'Another refresh run is already in progress' },
        { status: 409 }
      );
    }

    logger.error('[refresh-route] refresh crashed', {
      context: 'api/cron/keywords/refresh',
      metadata: { error: String(err) },
    });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
