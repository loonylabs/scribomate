/**
 * Shared authentication for cron endpoints.
 *
 * Cron routes are not user sessions — they are hit by scheduled jobs
 * (cron-job.org) and admin tooling. The caller proves authorization by sending
 * the `CRON_SECRET` env value via EITHER header style:
 *
 *   - `Authorization: Bearer <secret>`  (Vercel-cron convention)
 *   - `x-cron-secret: <secret>`          (cron-job.org convention)
 *
 * Both are accepted so scheduler configs are interchangeable and copy-paste-safe
 * across cron routes. (Historically the two cron routes diverged: one expected
 * Bearer because it was wired for Vercel cron, the other a custom header for
 * cron-job.org — this helper removes that foot-gun.)
 *
 * Fail-closed: when `CRON_SECRET` is not configured, every request is rejected.
 */

import type { NextRequest } from 'next/server';
import { logger } from '@/lib/logging';

/**
 * Returns true iff the request carries the correct cron secret in either the
 * `Authorization: Bearer` or the `x-cron-secret` header.
 */
export function verifyCronSecret(request: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;

  if (!expected) {
    // Better to refuse than to accept traffic on an unauthenticated endpoint.
    logger.error('CRON_SECRET env var not set — refusing cron request', {
      context: 'verifyCronSecret',
    });
    return false;
  }

  const authHeader = request.headers.get('authorization');
  const bearer = authHeader?.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length)
    : null;
  const custom = request.headers.get('x-cron-secret');

  return bearer === expected || custom === expected;
}
