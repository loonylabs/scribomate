/**
 * Next.js instrumentation hook — runs once when the server starts.
 *
 * Purpose: fail loudly at boot on configuration that would otherwise only
 * surface at the worst possible moment — e.g. misspelled Lemon Squeezy env
 * vars (see lib/lemon-squeezy/env.ts) stay silent until the first purchase.
 *
 * Diagnostics only — never throws, so a misconfiguration cannot take the
 * whole deployment down.
 */

export async function register() {
  // Edge runtime has no access to most server env vars; only check on Node.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  const { checkConfig } = await import('@/lib/lemon-squeezy/env');
  const { logger } = await import('@/lib/logging');

  const live = checkConfig('live');

  if (!live.ok) {
    logger.error('Lemon Squeezy live configuration incomplete — purchases will fail', {
      context: 'Startup',
      metadata: {
        missing: live.missing,
        misspelledPrefix: live.misspelled,
        hint: live.misspelled.length
          ? 'These are set as LEMON_SQUEEZY_* but must be LEMONSQUEEZY_* (no underscore after LEMON).'
          : undefined,
      },
    });
  }

  const test = checkConfig('test');
  logger.info('Payment configuration checked', {
    context: 'Startup',
    metadata: { liveReady: live.ok, adminTestPurchasesAvailable: test.ok },
  });
}
