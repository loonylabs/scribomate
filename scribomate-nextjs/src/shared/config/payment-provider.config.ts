/**
 * Payment Provider Configuration
 *
 * Lemon Squeezy is the sole payment provider for Scribomate.
 */

export type PaymentProvider = 'lemon_squeezy';

/**
 * Current payment provider - always Lemon Squeezy
 */
export const PAYMENT_PROVIDER: PaymentProvider = 'lemon_squeezy';

/**
 * Check if Lemon Squeezy is the active payment provider
 * @returns Always true (Lemon Squeezy is the only provider)
 */
export function isLemonSqueezy(): boolean {
  return true;
}

/**
 * Get the checkout API endpoint
 */
export function getCheckoutEndpoint(): string {
  return '/api/purchases/checkout-ls';
}

/**
 * Get the payment provider display name (for UI)
 */
export function getProviderDisplayName(): string {
  return 'Lemon Squeezy';
}
