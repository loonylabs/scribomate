/**
 * Lemon Squeezy Configuration
 *
 * Maps internal package IDs to Lemon Squeezy variant IDs
 */

import { requireEnv, type LSMode } from './env';

export type PackageId = 'starter' | 'creator' | 'pro';

/**
 * Get the Lemon Squeezy variant ID for a package (as number for SDK).
 *
 * Read per call rather than from a module-level map: the live and test stores
 * hold different variants, and a module constant would freeze whichever mode
 * happened to load first.
 *
 * @throws Error if package ID is invalid or variant ID is not configured
 */
export function getVariantId(packageId: string, mode: LSMode = 'live'): number {
  if (!isValidPackageId(packageId)) {
    throw new Error(`Invalid package ID: ${packageId}`);
  }

  return parseInt(requireEnv(`VARIANT_${packageId.toUpperCase()}`, mode), 10);
}

/**
 * Type guard to check if a string is a valid package ID
 */
export function isValidPackageId(id: string): id is PackageId {
  return id === 'starter' || id === 'creator' || id === 'pro';
}

/**
 * Lemon Squeezy checkout configuration
 */
export const LS_CHECKOUT_CONFIG = {
  /**
   * Whether to embed the checkout or redirect to Lemon Squeezy
   * false = redirect to LS checkout page (recommended for first implementation)
   */
  embed: false,

  /**
   * Whether to show the product media in checkout
   */
  media: true,

  /**
   * Whether to show the logo in checkout
   */
  logo: true,

  /**
   * Checkout theme
   */
  dark: false,

  /**
   * Button color (hex with #)
   */
  buttonColor: '#7C3AED', // Purple to match Scribomate branding
} as const;

/**
 * Success and cancel URLs for checkout redirects
 */
export function getCheckoutUrls() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  return {
    success: `${baseUrl}/payment-success?provider=lemon_squeezy`,
    cancel: `${baseUrl}/credit-packages`,
  };
}
