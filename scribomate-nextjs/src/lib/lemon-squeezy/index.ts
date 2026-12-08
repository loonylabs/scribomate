/**
 * Lemon Squeezy API Client
 *
 * Initializes the Lemon Squeezy SDK for server-side usage.
 * Must be called before using any Lemon Squeezy API functions.
 */

import { lemonSqueezySetup } from '@lemonsqueezy/lemonsqueezy.js';
import { logger } from '@/lib/logging';
import { requireEnv, type LSMode } from './env';

/** SDK holds a single global API key, so track which mode it was set up with. */
let initializedMode: LSMode | null = null;

/**
 * Initialize the Lemon Squeezy SDK for the given mode.
 *
 * The SDK is a module-level singleton — switching modes re-runs setup so the
 * next call uses the other store's key. Callers must therefore initialize
 * immediately before each API call, not once at startup.
 */
export function initLemonSqueezy(mode: LSMode = 'live'): void {
  if (initializedMode === mode) return;

  lemonSqueezySetup({
    apiKey: requireEnv('API_KEY', mode),
    onError: (error) => {
      logger.error('API Error', { context: 'LemonSqueezy', error: String(error) });
    },
  });

  initializedMode = mode;
}

/**
 * Get the store ID from environment (as number for SDK)
 */
export function getStoreId(mode: LSMode = 'live'): number {
  return parseInt(requireEnv('STORE_ID', mode), 10);
}

/**
 * Get the webhook secret for signature verification
 */
export function getWebhookSecret(mode: LSMode = 'live'): string {
  return requireEnv('WEBHOOK_SECRET', mode);
}

// Re-export commonly used functions from the SDK
export {
  createCheckout,
  getOrder,
  listOrders,
  getCustomer,
  listCustomers,
  getProduct,
  listProducts,
  getVariant,
  listVariants,
} from '@lemonsqueezy/lemonsqueezy.js';

// Re-export env helpers
export { checkConfig, isTestModeAvailable, readEnv, requireEnv } from './env';
export type { LSMode, LSConfigCheck } from './env';

// Re-export affiliate functions
export {
  listAffiliates,
  getAffiliate,
  findAffiliateByEmail,
  updateAffiliateToken,
  updateAffiliateCommission,
  syncAffiliateWithCoupon,
  getAffiliateHubUrl,
} from './affiliates';
