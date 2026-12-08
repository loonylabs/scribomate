/**
 * Cron-triggered routes must reach their own auth check.
 *
 * These routes carry a bearer secret instead of a session cookie, so the proxy
 * has to let them through — otherwise it answers 401 before the route runs, the
 * scheduler gets that 401 forever, and nothing anywhere says why. Shipped
 * exactly that way on 2026-09-06: the retry endpoint was live, the cron job was
 * configured, and every single run would have been rejected at the door.
 *
 * The route's own 401 and the proxy's are told apart by their body — the proxy
 * answers with the standard error envelope, the route with a bare
 * `{ error: 'Unauthorized' }`. That difference is what exposed it.
 */

import { describe, it, expect } from 'vitest';
import { isPublicRoute } from '@/proxy';

/**
 * Every route whose only credential is a bearer secret. Adding a cron endpoint
 * without adding it here is the mistake this list exists to catch.
 */
const BEARER_AUTHED_ROUTES = [
  '/api/system/backup',
  '/api/system/backup/status',
  '/api/system/order-confirmations/retry',
  '/api/cron/brevo-keepalive',
];

describe('cron-triggered routes bypass session auth', () => {
  it.each(BEARER_AUTHED_ROUTES)('%s reaches its own auth check', (route) => {
    expect(isPublicRoute(route)).toBe(true);
  });

  it('does not open the whole API by accident', () => {
    // Guards the shape of the fix: a prefix entry must not be so broad that
    // session-protected routes slip through with it.
    expect(isPublicRoute('/api/admin/email/order-confirmations')).toBe(false);
    expect(isPublicRoute('/api/purchases/history')).toBe(false);
  });
});
