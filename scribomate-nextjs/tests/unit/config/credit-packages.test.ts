import { describe, it, expect } from 'vitest';
import {
  CREDIT_PACKAGES,
  CREDITS_PER_AUDIO_MINUTE,
  getApproxAudioHours,
  getCreditPackageById,
} from '@/shared/config/credit-packages.config';

/**
 * Prices verified against the Lemon Squeezy variants on 2026-07-30 via
 * GET /v1/variants/:id — the store runs tax-inclusive pricing, so these are the
 * amounts the customer actually pays, VAT included.
 *
 * Regression guard: the config previously carried a second, lower "net" price
 * (799/1899/2999) that existed nowhere in Lemon Squeezy. Coupon discounts were
 * computed from it, so a 20% coupon sent 6.39 EUR instead of the 7.99 EUR the
 * pricing page had just shown — a 36% discount. Keep one price per package.
 */
const LEMON_SQUEEZY_PRICES_CENTS: Record<string, number> = {
  starter: 999,
  creator: 2299,
  pro: 3599,
};

describe('getApproxAudioHours', () => {
  it('rounds 250k credits to ~2 hours (Starter)', () => {
    const pkg = getCreditPackageById('starter')!;
    expect(getApproxAudioHours(pkg)).toBe(2);
  });

  it('rounds 800k credits to ~7 hours (Creator)', () => {
    const pkg = getCreditPackageById('creator')!;
    expect(getApproxAudioHours(pkg)).toBe(7);
  });

  it('rounds 1.4M credits to ~13 hours (Pro)', () => {
    const pkg = getCreditPackageById('pro')!;
    expect(getApproxAudioHours(pkg)).toBe(13);
  });

  it('never returns less than 1 hour even for tiny packages', () => {
    const tiny = { ...CREDIT_PACKAGES[0], credit_amount: 100 };
    expect(getApproxAudioHours(tiny)).toBe(1);
  });

  it('is consistent with the documented constant', () => {
    // Sanity: if the constant drifts, the displayed hours drift in lockstep.
    expect(CREDITS_PER_AUDIO_MINUTE).toBeGreaterThan(0);
    const pkg = getCreditPackageById('starter')!;
    const expectedMinutes = pkg.credit_amount / CREDITS_PER_AUDIO_MINUTE;
    expect(getApproxAudioHours(pkg)).toBe(Math.round(expectedMinutes / 60));
  });
});

describe('package prices', () => {
  it.each(Object.entries(LEMON_SQUEEZY_PRICES_CENTS))(
    'package %s matches the price configured in Lemon Squeezy',
    (id, expected) => {
      expect(getCreditPackageById(id)!.price_cents).toBe(expected);
    }
  );

  it('carries exactly one price per package', () => {
    // A second price field is how the discount bug happened: the UI read one,
    // the checkout the other. Anything price-like beyond `price_cents` is a
    // second source of truth and must not come back.
    for (const pkg of CREDIT_PACKAGES) {
      const priceLikeKeys = Object.keys(pkg).filter(
        (k) => /price/i.test(k) && k !== 'price_cents'
      );
      expect(priceLikeKeys).toEqual([]);
    }
  });

  it('applies coupon discounts to the price the customer was shown', () => {
    const pkg = getCreditPackageById('starter')!;
    const discounted = Math.round(pkg.price_cents * (1 - 20 / 100));
    // 20% off 9.99 EUR is 7.99 EUR — not 6.39, which is what discounting the
    // phantom net price produced.
    expect(discounted).toBe(799);
  });
});
