/**
 * Credit Ledger Metadata Types
 *
 * Standardized structure for credit_ledger.metadata JSONB field.
 * Currently uses Lemon Squeezy as the sole payment provider.
 */

/**
 * Billing Address structure (provider-agnostic)
 */
export interface BillingAddress {
  country: string;
  city?: string;
  postal_code?: string;
  line1?: string;
  line2?: string | null;
  state?: string;
}

/**
 * Lemon Squeezy-specific payment data
 */
export interface LemonSqueezyPaymentData {
  order_id: string;
  order_item_id: string;
  customer_id: string;
  product_id: string;
  variant_id: string;
  identifier: string; // Short order identifier (e.g., "LS-1234")
  status: string; // 'paid', 'pending', 'refunded', etc.
  subtotal: number; // Amount before tax (in cents)
  discount_total: number; // Discount amount (in cents)
  tax: number; // Tax amount (in cents)
  total: number; // Total amount (in cents)
  currency: string; // e.g., 'EUR', 'USD'
  created_at: string; // ISO timestamp
  /** Human-facing order number from the dashboard. Needed to locate an order for refunds. */
  order_number?: number;
  /** Tax rate as a decimal percentage, e.g. "19.00". Absent when no tax applied. */
  tax_rate?: string;
  /** Tax name, e.g. "VAT". Null on the wire when no tax was applied. */
  tax_name?: string | null;
  /** Whether the store charged tax-inclusive — decides how to read `total`. */
  tax_inclusive?: boolean;
  /** Test-store order. Never revenue. */
  test_mode?: boolean;
  /**
   * Amount actually sent back, in cents. Need not equal `total` — Lemon Squeezy
   * can refund part of an order. Absent on non-refund events; when absent on a
   * refund the whole order is assumed, which is the pre-2026-07 behaviour.
   */
  refunded_amount?: number;
}

/**
 * Payment provider union type
 * Note: Legacy entries may contain 'stripe' provider data from historical transactions
 */
export type PaymentProviderData =
  | {
      provider: 'lemon_squeezy';
      lemon_squeezy: LemonSqueezyPaymentData;
    }
  | {
      provider: 'coupon_100'; // 100% discount, no actual payment
    }
  | {
      provider: 'manual'; // Manual credit allocation by admin
    }
  | {
      provider: 'stripe'; // Legacy - no longer used for new transactions
      stripe: unknown;
    };

/**
 * Customer information from payment provider
 */
export interface CustomerInfo {
  email?: string;
  name?: string;
  billing_address?: BillingAddress;
}

/**
 * Purchase context information
 */
export interface PurchaseContext {
  purchase_id: string; // UUID reference to credit_purchases table
  package_id: string; // Package identifier (starter, creator, pro)
}

/**
 * Complete Credit Ledger Metadata structure
 */
export interface CreditLedgerMetadata {
  purchase: PurchaseContext;
  payment?: PaymentProviderData;
  customer?: CustomerInfo;
}

/**
 * Legacy metadata format (backwards compatibility)
 */
export interface LegacyCreditLedgerMetadata {
  purchase_id: string;
  package_id: string;
}

/**
 * Type guard to check if metadata is legacy format
 */
export function isLegacyMetadata(metadata: unknown): metadata is LegacyCreditLedgerMetadata {
  return (
    metadata !== null &&
    typeof metadata === 'object' &&
    'purchase_id' in metadata &&
    'package_id' in metadata &&
    !('purchase' in metadata)
  );
}

/**
 * Helper to create minimal metadata (for 100% coupons)
 */
export function createMinimalMetadata(purchaseId: string, packageId: string): CreditLedgerMetadata {
  return {
    purchase: {
      purchase_id: purchaseId,
      package_id: packageId,
    },
    payment: {
      provider: 'coupon_100',
    },
  };
}

/**
 * Helper to create Lemon Squeezy payment metadata
 */
export function createLemonSqueezyMetadata(
  purchaseId: string,
  packageId: string,
  lsData: LemonSqueezyPaymentData,
  customerInfo?: CustomerInfo
): CreditLedgerMetadata {
  return {
    purchase: {
      purchase_id: purchaseId,
      package_id: packageId,
    },
    payment: {
      provider: 'lemon_squeezy',
      lemon_squeezy: lsData,
    },
    customer: customerInfo,
  };
}
