/**
 * Purchase Service Unit Tests
 * Tests the 100% coupon flow to ensure correct balance is returned from confirmPurchase
 *
 * This test verifies the fix for the bug where newBalance was showing 0 instead of
 * the actual balance after a 100% coupon purchase. The fix was to use the return
 * value from confirmPurchase() instead of making a separate getUserBalance() call.
 *
 * Note: The service now only supports Lemon Squeezy (Stripe was removed).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies before importing service
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({})),
}));

vi.mock('@/shared/config/credit-packages.config', () => {
  const pkg = {
    id: 'pkg-starter',
    display_name: 'Starter',
    credit_amount: 500000,
    price_cents: 999,
    is_active: true,
  };
  return {
    getCreditPackageById: vi.fn((id: string) => (id === 'pkg-starter' ? pkg : null)),
    CREDIT_PACKAGES: [pkg],
  };
});

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/lemon-squeezy', () => ({
  initLemonSqueezy: vi.fn(),
  createCheckout: vi.fn(),
  getStoreId: vi.fn(() => 'store-123'),
}));

vi.mock('@/lib/lemon-squeezy/config', () => ({
  getVariantId: vi.fn(() => 'variant-123'),
  getCheckoutUrls: vi.fn(() => ({ success: 'http://localhost/success', cancel: 'http://localhost/cancel' })),
  LS_CHECKOUT_CONFIG: {
    embed: false,
    media: false,
    logo: true,
    dark: false,
    buttonColor: '#000000',
  },
}));

vi.mock('@/lib/config/featureFlags', () => ({
  isFeatureEnabled: vi.fn(() => true),
}));

import { PurchaseService } from '@/lib/services/billing/purchase.service';

describe('PurchaseService - 100% Coupon newBalance Fix', () => {
  let service: PurchaseService;

  const mockUserId = 'user-123';
  const mockUserEmail = 'test@example.com';
  const mockPackageId = 'pkg-starter';
  const mockCouponCode = 'TEST100';
  const mockPurchaseId = 'purchase-123';
  const expectedNewBalance = 1500000;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PurchaseService();
  });

  describe('Lemon Squeezy 100% coupon flow', () => {
    it('uses newBalance from confirmPurchase result, not separate getUserBalance call', async () => {
      // Mock validateCoupon to return 100% discount
      vi.spyOn(service, 'validateCoupon').mockResolvedValue({
        valid: true,
        message: 'Coupon valid',
        coupon_id: 'coupon-456',
        coupon_type: 'percent_discount',
        discount_percent: 100,
      });

      // Mock initiatePurchase
      vi.spyOn(service as any, 'initiatePurchase').mockResolvedValue({
        id: mockPurchaseId,
        user_id: mockUserId,
        package_id: mockPackageId,
        credits_purchased: 500000,
      });

      // Mock getAffiliateTokenForCoupon (called in LS flow before 100% check)
      vi.spyOn(service as any, 'getAffiliateTokenForCoupon').mockResolvedValue(null);

      // Mock confirmPurchase to return the expected new balance
      const confirmPurchaseSpy = vi.spyOn(service, 'confirmPurchase').mockResolvedValue({
        success: true,
        newBalance: expectedNewBalance,
      });

      // Mock getUserBalance - this should NOT be called for 100% coupon flow after our fix
      const getUserBalanceSpy = vi.spyOn(service, 'getUserBalance').mockResolvedValue(0);

      // Act
      const result = await service.createLemonSqueezyCheckout(
        mockUserId,
        mockUserEmail,
        mockPackageId,
        mockCouponCode
      );

      // Assert
      expect(result.credits_allocated).toBe(true);
      expect(result.newBalance).toBe(expectedNewBalance);

      // Key assertion: confirmPurchase was called
      expect(confirmPurchaseSpy).toHaveBeenCalledWith(
        mockUserId,
        mockPurchaseId,
        'FREE_COUPON_100_PERCENT'
      );

      // Key assertion: getUserBalance should NOT be called anymore (this was the bug)
      expect(getUserBalanceSpy).not.toHaveBeenCalled();
    });
  });
});
