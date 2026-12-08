'use client';

/**
 * CreditPackagesScreen
 *
 * Purchase credit packages with Lemon Squeezy integration.
 * Includes § 356 Abs. 5 BGB compliance for digital content purchases.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { Button } from '@/components/design-system';
import { SubPageHeader, BetaGuard } from '@/components/shared';
import { WithdrawalCheckbox } from '@/components/shared/WithdrawalCheckbox';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/hooks/useToast';
import { useFeatureFlag } from '@/lib/hooks/useFeatureFlag';
import { getAllCreditPackages, CreditPackage, formatPrice, formatCreditsFull } from '@/shared/config/credit-packages.config';
import { PricingPackageGrid } from '@/components/shared/Pricing/PricingPackageGrid';
import { getCheckoutEndpoint } from '@/shared/config/payment-provider.config';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { cn } from '@/lib/utils';

import { apiFetch } from '@/lib/api/apiFetch';
export default function CreditPackagesPage() {
  const { t } = useTranslation();
  const { user, session } = useAuth();
  const toast = useToast();
  const accessToken = session?.access_token;

  const [couponCode, setCouponCode] = useState('');
  const [couponValidation, setCouponValidation] = useState<{
    valid: boolean;
    message: string;
    discount_percent?: number;
    coupon_type?: string;
    applicable_packages?: string[] | null;
  } | null>(null);
  const [purchaseLoading, setPurchaseLoading] = useState(false);

  const { isAdmin } = useUserRole();

  // Feature flag: when false, only 100% coupons allow checkout
  const livePaymentsEnabled = useFeatureFlag('livePaymentsEnabled');
  const has100PercentCoupon = couponValidation?.valid && couponValidation?.discount_percent === 100;
  const isPurchaseAllowed = livePaymentsEnabled || has100PercentCoupon || isAdmin;

  // Calculate discounted display price (gross)
  const getDiscountedDisplayPrice = (pkg: CreditPackage): number => {
    if (couponValidation?.valid && couponValidation.discount_percent) {
      return Math.round(pkg.price_cents * (1 - couponValidation.discount_percent / 100));
    }
    return pkg.price_cents;
  };

  // Purchase modal state
  const [selectedPackage, setSelectedPackage] = useState<CreditPackage | null>(null);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [withdrawalConsent, setWithdrawalConsent] = useState(false);
  const [withdrawalError, setWithdrawalError] = useState(false);

  const packages = getAllCreditPackages();


  const handleValidateCoupon = async () => {
    if (!couponCode.trim()) return;

    try {
      // Use internal Next.js API route
      const response = await apiFetch('/api/purchases/coupon/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ couponCode: couponCode.toUpperCase() })
      });
      const result = await response.json();
      // Store full result including discount_percent and applicable_packages
      setCouponValidation({
        valid: result.valid,
        message: result.message,
        discount_percent: result.discount_percent ? Number(result.discount_percent) : undefined,
        coupon_type: result.coupon_type,
        applicable_packages: result.applicable_packages,
      });
    } catch (error: any) {
      setCouponValidation({ valid: false, message: error.message || 'Validation failed' });
    }
  };

  // Check if coupon is valid for a specific package
  const isCouponValidForPackage = (packageId: string): boolean => {
    if (!couponValidation?.valid) return true; // No valid coupon = all packages available
    if (!couponValidation.applicable_packages || couponValidation.applicable_packages.length === 0) {
      return true; // No restrictions = all packages
    }
    return couponValidation.applicable_packages.includes(packageId);
  };

  const handleBuyPackage = (pkg: CreditPackage) => {
    if (!user) {
      toast.warning(t('creditPackages.loginRequired', 'Please sign in to purchase credits'));
      return;
    }

    // Check if coupon is valid for this package
    if (!isCouponValidForPackage(pkg.id)) {
      toast.error(t('creditPackages.couponNotValidForPackage', 'Coupon is not valid for this package'));
      return;
    }

    // Reset consent for each new purchase (§ 356 Abs. 5 BGB)
    setWithdrawalConsent(false);
    setWithdrawalError(false);
    setSelectedPackage(pkg);
    setShowPurchaseModal(true);
  };

  const closePurchaseModal = () => {
    setShowPurchaseModal(false);
    setSelectedPackage(null);
    setWithdrawalConsent(false);
    setWithdrawalError(false);
  };

  const confirmPurchase = async () => {
    if (!selectedPackage || !user) return;

    if (!withdrawalConsent) {
      setWithdrawalError(true);
      return;
    }

    setPurchaseLoading(true);
    try {
      if (!accessToken) {
        toast.error(t('creditPackages.loginRequired', 'Please sign in to purchase credits'));
        setPurchaseLoading(false);
        return;
      }

      // Use internal Next.js API route (dynamically switches between Stripe/LS)
      const response = await fetch(getCheckoutEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          package_id: selectedPackage.id,
          coupon_code: couponCode || undefined,
          withdrawal_consent: true,
          withdrawal_consent_timestamp: new Date().toISOString()
        })
      });

      const data = await response.json();
      closePurchaseModal();

      // 100% Coupon - Credits directly allocated
      if (data.credits_allocated) {
        toast.successWithQuota(t('creditPackages.successMessage', 'Credits added successfully!'), {
          creditsRemaining: data.newBalance || 0
        });
        setPurchaseLoading(false);
        return;
      }

      // Redirect to payment provider (Stripe or Lemon Squeezy)
      if (data.checkoutUrl) {
        toast.info(t('creditPackages.redirecting', 'Redirecting to payment...'));
        window.location.href = data.checkoutUrl;
        return;
      }

      toast.error(t('creditPackages.errorMessage', 'Something went wrong'));
      setPurchaseLoading(false);

    } catch (error: any) {
      toast.error(error.message || t('creditPackages.errorMessage', 'Something went wrong'));
      setPurchaseLoading(false);
    }
  };

  return (
    <BetaGuard>
    <OfflineGate>
    <ScreenLayout withHeader={!showPurchaseModal}>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/5 blur-[120px] rounded-full animate-pulse" style={{ animationDelay: '2s' }} />
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 relative z-10">
        {/* Page Title */}
        <SubPageHeader
          title={t('creditPackages.title', 'Credits')}
          subtitle={t('creditPackages.subtitle', 'Acquire the creative fuel needed to power your next generations.')}
          dividerGradient="from-violet-600 to-emerald-500"
        />

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Coupon Section - open to every signed-in user since payments went live */}
          <div className="lg:col-span-1">
            <div className="p-6 bg-panel rounded-3xl border border-border/40 shadow-xl sticky top-20">
              <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
                {t('creditPackages.haveCoupon', 'Promotion')}
              </h3>
              <div className="space-y-4">
                <input
                  type="text"
                  placeholder={t('creditPackages.couponPlaceholder', 'CODE')}
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  className="w-full px-4 py-3 bg-highlight border border-border rounded-xl text-text-primary text-sm font-bold tracking-widest focus:border-violet-500/50 outline-none transition-all"
                />
                <button
                  onClick={handleValidateCoupon}
                  className="w-full py-3 bg-highlight border border-border text-text-muted hover:text-text-primary hover:border-violet-500/50 rounded-xl text-[10px] font-bold tracking-[0.2em] uppercase transition-all"
                >
                  {t('creditPackages.applyCoupon', 'Apply')}
                </button>
              </div>
              {couponValidation && (
                <div className="mt-4 space-y-2">
                  <p className={cn(
                    "text-[10px] font-bold tracking-widest uppercase",
                    couponValidation.valid ? "text-emerald-500" : "text-red-500"
                  )}>
                    {couponValidation.valid
                      ? `${t('creditPackages.couponValid', 'Coupon valid')} (−${couponValidation.discount_percent}%)`
                      : t('creditPackages.couponInvalid', couponValidation.message)}
                  </p>
                  {couponValidation.valid && couponValidation.applicable_packages && couponValidation.applicable_packages.length > 0 && (
                    <p className="text-[10px] text-text-muted">
                      {t('creditPackages.validForPackages', 'Valid for')}: {couponValidation.applicable_packages.map(p =>
                        packages.find(pkg => pkg.id === p)?.display_name || p
                      ).join(', ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Packages Grid — shared price display (identical for anon + logged-in) */}
          <PricingPackageGrid
            coupon={couponValidation}
            className="lg:col-span-3"
            renderAction={(pkg, { hasCouponRestriction }) =>
              isPurchaseAllowed ? (
                <>
                  <Button
                    variant="cta"
                    size="md"
                    fullWidth
                    uppercase
                    onClick={() => handleBuyPackage(pkg)}
                    disabled={purchaseLoading || hasCouponRestriction}
                    className="rounded-2xl"
                  >
                    {purchaseLoading
                      ? t('creditPackages.processing', 'Processing...')
                      : hasCouponRestriction
                        ? t('creditPackages.couponNotValidHere', 'Coupon not valid')
                        : t('creditPackages.buyNow', 'Purchase')}
                  </Button>
                  <p className="mt-3 text-[10px] text-text-muted text-center italic">
                    {t('creditPackages.vatDisclaimerShort', '* Prices in EUR. Payment and tax handling via Lemon Squeezy. Final price at checkout.')}
                  </p>
                </>
              ) : (
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  uppercase
                  disabled
                  className="rounded-2xl"
                >
                  {t('creditPackages.comingSoon', 'Demnächst')}
                </Button>
              )
            }
          />
        </div>

        {/* Disclaimers */}
        <div className="max-w-3xl mx-auto mt-6 space-y-1 text-center">
          <p className="text-[10px] text-text-muted">
            {t('creditPackages.audioDisclaimer', '** Approximate audiobook length. Actual duration depends on book length, voice, and pacing.')}
          </p>
        </div>
      </div>

      {/* Purchase Confirmation Modal */}
      {showPurchaseModal && selectedPackage && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-6">
          <div className="bg-panel rounded-3xl max-w-2xl w-full max-h-[90vh] shadow-2xl border border-border/40 overflow-hidden flex flex-col animate-scale-in">
            {/* Modal Header */}
            <div className="px-6 py-3 border-b border-border/40 flex items-center justify-between">
              <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
                {t('legal.consentCheckbox.purchaseConfirmTitle', 'Confirm')}
              </h2>
              <button
                onClick={closePurchaseModal}
                className="p-2 rounded-full hover:bg-highlight text-text-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body - scrollable */}
            <div className="p-8 space-y-8 overflow-y-auto flex-1">
              {/* Package Summary */}
              <div className="p-6 bg-highlight rounded-2xl border border-border/40">
                <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-4">
                  Selection
                </h3>
                <div className="flex justify-between items-end">
                  <div>
                    <p className="text-xl font-serif font-bold text-text-primary">{selectedPackage.display_name}</p>
                    <p className="text-sm text-text-secondary font-light">{formatCreditsFull(selectedPackage.credit_amount)} Credits</p>
                  </div>
                  <div className="text-right">
                    {couponValidation?.valid && couponValidation.discount_percent ? (
                      <p className="text-3xl font-serif font-bold text-violet-500">
                        €{(getDiscountedDisplayPrice(selectedPackage) / 100).toFixed(2)}
                      </p>
                    ) : (
                      <p className="text-3xl font-serif font-bold text-text-primary">
                        {formatPrice(selectedPackage)}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Legal Notice */}
              <div className="p-6 rounded-2xl bg-blue-500/5 border border-blue-500/20">
                <p className="text-xs text-blue-500/80 leading-relaxed font-light">
                  {t('legal.consentCheckbox.digitalContentNotice',
                    'Digital content is made available immediately. By proceeding, you acknowledge the immediate execution of the contract and waive your 14-day right of withdrawal.')}
                </p>
              </div>

              {/* Withdrawal Checkbox */}
              <WithdrawalCheckbox
                checked={withdrawalConsent}
                onChange={(checked) => {
                  setWithdrawalConsent(checked);
                  if (checked) setWithdrawalError(false);
                }}
                error={withdrawalError}
              />
            </div>

            {/* Modal Footer */}
            <div className="px-8 py-4 bg-highlight/50 flex gap-4">
              <Button
                variant="secondary"
                size="lg"
                uppercase
                onClick={closePurchaseModal}
                className="flex-1 rounded-2xl py-4"
              >
                {t('legal.consentCheckbox.purchaseCancel', 'Cancel')}
              </Button>
              <Button
                variant="cta"
                size="lg"
                uppercase
                onClick={confirmPurchase}
                disabled={purchaseLoading}
                isLoading={purchaseLoading}
                className="flex-1 rounded-2xl py-4"
              >
                {t('legal.consentCheckbox.purchaseConfirm', 'Confirm')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ScreenLayout>
    </OfflineGate>
    </BetaGuard>
  );
}
