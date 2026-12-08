/**
 * Credit Packages Configuration
 *
 * Defines available credit packages for purchase.
 *
 * MIGRATION NOTE (2024-12-29):
 * Prices changed from USD to EUR for Lemon Squeezy integration.
 * Previous USD: $5, $17, $35
 *
 * UPDATE (2026-01-12):
 * Adjusted packages for better value proposition.
 *
 * UPDATE (2026-01-28):
 * New pricing structure:
 * - Starter: 250k Credits / 9.99 EUR
 * - Creator: 800k Credits / 22.99 EUR
 * - Pro: 1.4M Credits / 35.99 EUR
 *
 * FIX (2026-07-30): removed the second "net" price.
 * The config used to carry both a net `price_cents` (799) and a gross
 * `display_price_cents` (999), on the assumption that Lemon Squeezy adds VAT on
 * top. It does not: the store runs tax-inclusive pricing, and the variants are
 * configured at 999/2299/3599 — verified via GET /v1/variants/:id. The net value
 * existed nowhere outside this file, yet coupon discounts were computed from it,
 * so a 20% coupon charged 6.39 EUR while the pricing page promised 7.99 EUR.
 * One price per package now: what Lemon Squeezy charges, VAT included.
 */

export interface CreditPackage {
  id: string;
  display_name: string;
  credit_amount: number;
  /**
   * Price in cents as configured in Lemon Squeezy — the amount the customer
   * pays, VAT included (store runs tax-inclusive pricing). Single source of
   * truth: display, coupon maths and checkout all read this field.
   */
  price_cents: number;
  currency: 'EUR' | 'USD';
  display_savings_percent: number;
  order: number;
}

/**
 * Approximate credit cost per minute of generated audiobook (LLM text + TTS).
 *
 * Derived from a real 5-section book + audio export:
 *   27,500 credits (4,300 LLM + 23,200 TTS) ≈ 15.5 min audio
 *   → ~1,775 credits/min. Rounded to 1,800 for a slightly conservative display.
 *
 * Used to translate a package's credit_amount into an "≈ X hrs audiobook"
 * value on the pricing/credit-packages pages. If the underlying cost shifts
 * (model price changes, TTS provider swap), adjust this single constant.
 */
export const CREDITS_PER_AUDIO_MINUTE = 1800;

/**
 * Included features for all packages (displayed on pricing page)
 * Keys are i18n translation keys under creditPackages.features.*
 */
export const PACKAGE_FEATURE_KEYS = [
  'miraCards',
  'whiteboard',
  'imageGeneration',
  'audioForContent',
  'timelineVideoExport',
  'pdfEpubExport',
] as const;

/**
 * Fallback feature labels (if translations not loaded)
 */
export const PACKAGE_FEATURES_FALLBACK: Record<string, string> = {
  miraCards: 'Mira Cards',
  whiteboard: 'Whiteboard',
  imageGeneration: 'AI Image Generation',
  audioForContent: 'Audio for Audiobooks & Videos',
  timelineVideoExport: 'Timeline Editor & Video Export',
  pdfEpubExport: 'PDF & EPUB Export',
};

export const CREDIT_PACKAGES: CreditPackage[] = [
  {
    id: 'starter',
    display_name: 'Starter',
    credit_amount: 250_000,
    price_cents: 999, // 9.99 EUR incl. VAT
    currency: 'EUR',
    display_savings_percent: 0,
    order: 1,
  },
  {
    id: 'creator',
    display_name: 'Creator',
    credit_amount: 800_000,
    price_cents: 2299, // 22.99 EUR incl. VAT
    currency: 'EUR',
    display_savings_percent: 26,
    order: 2,
  },
  {
    id: 'pro',
    display_name: 'Pro',
    credit_amount: 1_400_000,
    price_cents: 3599, // 35.99 EUR incl. VAT
    currency: 'EUR',
    display_savings_percent: 33,
    order: 3,
  },
];

export function getCreditPackageById(id: string): CreditPackage | null {
  return CREDIT_PACKAGES.find((pkg) => pkg.id === id) || null;
}

export function getPricePerCredit(packageId: string): number {
  const pkg = getCreditPackageById(packageId);
  if (!pkg) return 0;
  return pkg.price_cents / pkg.credit_amount;
}

export function getAllCreditPackages(): CreditPackage[] {
  return [...CREDIT_PACKAGES].sort((a, b) => a.order - b.order);
}

/**
 * Format the package price (e.g., "€9.99") — VAT included, same value in the
 * UI, in coupon maths and at checkout.
 */
export function formatPrice(pkg: CreditPackage): string {
  const symbol = pkg.currency === 'EUR' ? '\u20AC' : '$';
  return symbol + (pkg.price_cents / 100).toFixed(2);
}

/**
 * @deprecated Alias for formatPrice — no callers left, kept only so an external
 * import does not break silently. Remove once verified unused.
 */
export function formatDisplayPrice(pkg: CreditPackage): string {
  const symbol = pkg.currency === 'EUR' ? '\u20AC' : '$';
  return symbol + (pkg.price_cents / 100).toFixed(2);
}

/**
 * Format credit amount for display with adaptive decimals
 * Examples: 250000 -> "0.25M", 800000 -> "0.8M", 1400000 -> "1.4M"
 * @deprecated Use formatCreditsFull for new UI — full numbers look more impactful
 */
export function formatCreditsCompact(credits: number): string {
  const millions = credits / 1_000_000;
  // Remove trailing zeros: 0.80 -> 0.8, 1.40 -> 1.4, 0.25 -> 0.25
  const formatted = millions.toFixed(2).replace(/\.?0+$/, '');
  return `${formatted}M`;
}

/**
 * Format credit amount as full localized number
 * Examples: 250000 -> "250.000", 800000 -> "800.000", 1400000 -> "1.400.000"
 */
export function formatCreditsFull(credits: number): string {
  return credits.toLocaleString('de-DE');
}

/**
 * Approximate audiobook hours for a credit package, rounded to whole hours.
 *
 * Example: 250,000 credits / 1,800 credits-per-min = ~138.9 min ≈ 2 hours.
 * Marketing surface — never used for billing or credit reservation.
 */
export function getApproxAudioHours(pkg: CreditPackage): number {
  const minutes = pkg.credit_amount / CREDITS_PER_AUDIO_MINUTE;
  return Math.max(1, Math.round(minutes / 60));
}
