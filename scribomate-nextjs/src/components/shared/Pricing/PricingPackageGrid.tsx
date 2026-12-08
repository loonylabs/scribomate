'use client';

/**
 * PricingPackageGrid — shared credit-package cards with prices.
 *
 * Single source of truth for how a credit package is presented (price,
 * €/100K, savings/coupon badges, credits, audio hours, feature checklist).
 * Both the anonymous marketing page (`/credit-promo`) and the authenticated
 * purchase page (`/credit-packages`) render this, so the price display can
 * never drift between logged-out and logged-in users.
 *
 * The per-package call-to-action is injected via `renderAction`:
 * - anonymous  → "register to buy" button that opens the login dialog
 * - logged-in  → real buy button + BGB withdrawal modal
 *
 * `coupon` is optional (admin discount preview). When absent, static prices
 * are shown — which is the case for every non-admin surface.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import {
  CreditPackage,
  getAllCreditPackages,
  formatPrice,
  formatCreditsFull,
  getApproxAudioHours,
  PACKAGE_FEATURE_KEYS,
  PACKAGE_FEATURES_FALLBACK,
} from '@/shared/config/credit-packages.config';
import { cn } from '@/lib/utils';

export interface PricingCouponState {
  valid: boolean;
  discount_percent?: number;
  applicable_packages?: string[] | null;
}

interface PricingPackageGridProps {
  /**
   * Per-package action slot (buy button, register CTA, disclaimers).
   * `hasCouponRestriction` is true when a valid coupon does NOT apply to
   * this package (card is dimmed) — lets the caller disable its button.
   */
  renderAction: (
    pkg: CreditPackage,
    ctx: { hasCouponRestriction: boolean }
  ) => React.ReactNode;
  /** Optional admin coupon preview. Omit for the standard (static-price) view. */
  coupon?: PricingCouponState | null;
  /** Extra class on the grid wrapper (e.g. column span next to a coupon sidebar). */
  className?: string;
}

export function PricingPackageGrid({
  renderAction,
  coupon,
  className,
}: PricingPackageGridProps) {
  const { t } = useTranslation();
  const packages = getAllCreditPackages();

  const isCouponValidForPackage = (packageId: string): boolean => {
    if (!coupon?.valid) return true;
    if (!coupon.applicable_packages || coupon.applicable_packages.length === 0) {
      return true;
    }
    return coupon.applicable_packages.includes(packageId);
  };

  const getDiscountedDisplayPrice = (pkg: CreditPackage): number => {
    if (coupon?.valid && coupon.discount_percent) {
      return Math.round(pkg.price_cents * (1 - coupon.discount_percent / 100));
    }
    return pkg.price_cents;
  };

  return (
    <div className={cn('grid grid-cols-1 md:grid-cols-3 gap-8', className)}>
      {packages.map((pkg) => {
        const isCreator = pkg.id === 'creator';
        const couponValidForPackage = isCouponValidForPackage(pkg.id);
        const hasCouponRestriction = !!coupon?.valid && !couponValidForPackage;
        const hasActiveDiscount = !!coupon?.valid && !!coupon.discount_percent;

        return (
          <div
            key={pkg.id}
            className={cn(
              'relative flex flex-col p-6 rounded-3xl transition-all duration-500 h-full bg-panel border shadow-2xl group',
              hasCouponRestriction
                ? 'border-border/20 opacity-50'
                : isCreator
                  ? 'border-violet-500/30 ring-1 ring-violet-500/10 scale-105 z-10'
                  : 'border-border/40 hover:border-violet-500/30'
            )}
          >
            {/* Best Value Badge */}
            {isCreator && (
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="px-4 py-1 bg-violet-600 text-white text-[10px] font-bold tracking-[0.2em] uppercase rounded-full shadow-lg">
                  {t('creditPackages.recommended', 'Empfohlen')}
                </span>
              </div>
            )}

            {/* Savings Badge (static package saving, hidden while a coupon is active) */}
            {pkg.display_savings_percent > 0 && !coupon?.valid && (
              <div className="absolute top-4 right-4 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 rounded-full text-[10px] font-bold tracking-widest uppercase">
                -{pkg.display_savings_percent}%
              </div>
            )}

            {/* Coupon Discount Badge */}
            {hasActiveDiscount && (
              <div className="absolute top-4 right-4 px-3 py-1 bg-violet-500/10 border border-violet-500/30 text-violet-500 rounded-full text-[10px] font-bold tracking-widest uppercase animate-pulse">
                −{coupon!.discount_percent}% {t('creditPackages.discount', 'Rabatt')}
              </div>
            )}

            <h3 className="text-xl font-serif font-bold mb-4 text-text-primary">
              {pkg.display_name}
            </h3>

            {/* Price + Price per 100k */}
            <div className="mb-6">
              {hasActiveDiscount ? (
                <div className="flex flex-col">
                  <span className="text-lg text-text-muted line-through font-light">
                    {formatPrice(pkg)}
                  </span>
                  <div className="flex items-baseline justify-between">
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-serif font-bold text-violet-500">
                        €{(getDiscountedDisplayPrice(pkg) / 100).toFixed(2)}
                      </span>
                      <span className="text-lg text-violet-500/60">*</span>
                    </div>
                    <span className="text-[10px] text-text-muted font-bold tracking-widest uppercase">
                      {((getDiscountedDisplayPrice(pkg) / pkg.credit_amount) * 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}€/100K
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline justify-between">
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-serif font-bold text-text-primary">
                      {formatPrice(pkg)}
                    </span>
                    <span className="text-lg text-text-muted">*</span>
                  </div>
                  <span className="text-[10px] text-text-muted font-bold tracking-widest uppercase">
                    {((pkg.price_cents / pkg.credit_amount) * 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}€/100K
                  </span>
                </div>
              )}
            </div>

            {/* Credits + Audio hours */}
            <div className="mb-6 p-4 bg-highlight rounded-2xl border border-border/40">
              <p className="font-serif font-bold text-lg text-text-primary mb-1">
                {formatCreditsFull(pkg.credit_amount)} Credits
              </p>
              <p className="text-xs text-text-secondary font-light uppercase tracking-widest">
                {t('creditPackages.audioHoursLabel', '≈ {{hours}} hrs audiobook', {
                  hours: getApproxAudioHours(pkg),
                })}**
              </p>
            </div>

            {/* Included Features */}
            <div className="mb-6 space-y-1.5">
              {PACKAGE_FEATURE_KEYS.map((featureKey) => (
                <div key={featureKey} className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3 text-emerald-500" strokeWidth={3} />
                  </div>
                  <span className="text-sm text-text-secondary font-light">
                    {t(`creditPackages.features.${featureKey}`, PACKAGE_FEATURES_FALLBACK[featureKey])}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex-1" />

            {/* Caller-provided action (buy button / register CTA / disclaimers) */}
            {renderAction(pkg, { hasCouponRestriction })}
          </div>
        );
      })}
    </div>
  );
}
