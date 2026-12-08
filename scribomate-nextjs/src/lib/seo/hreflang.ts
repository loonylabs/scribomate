/**
 * SEO helpers for hreflang, canonical and OG locale.
 *
 * In the URL scheme (`src/lib/i18n/locale.ts`):
 *   DE (default): /pricing                 → canonical = SITE_URL/pricing
 *   EN:           /en/pricing              → canonical = SITE_URL/en/pricing
 *
 * Usage in `generateMetadata`:
 *
 *   const alternates = buildAlternates({
 *     pathDe: '/pricing',
 *     pathEn: '/en/pricing',
 *     currentLocale,
 *   });
 *   return { alternates, openGraph: { locale: ogLocale(currentLocale), ... } };
 *
 * For pages with localized slugs (blog categories) the caller passes the
 * locale-specific path instead of one identical path variable.
 */

import type { Locale } from '@/lib/i18n/locale';
import { DEFAULT_LOCALE, ENABLED_LOCALES } from '@/lib/i18n/locale';

const SITE_URL = (
  process.env.NEXT_PUBLIC_APP_URL ?? 'https://scribomate.ai'
).replace(/\/$/, '');

interface BuildAlternatesArgs {
  /** Path of the DE variant, ALWAYS without the `/de` prefix (e.g. `/pricing`, `/blog/personalisierte-geschichten`). */
  pathDe: string;
  /** Path of the EN variant with the `/en` prefix (e.g. `/en/pricing`, `/en/blog/personalized-stories`). */
  pathEn: string;
  /** Locale of the page currently being rendered (for `canonical`). */
  currentLocale: Locale;
}

export interface AlternatesMetadata {
  canonical: string;
  languages: {
    de: string;
    /** Absent while English is switched off (`ENABLED_LOCALES`). */
    en?: string;
    'x-default': string;
  };
}

export function buildAlternates({
  pathDe,
  pathEn,
  currentLocale,
}: BuildAlternatesArgs): AlternatesMetadata {
  const urlDe = `${SITE_URL}${pathDe}`;
  const urlEn = `${SITE_URL}${pathEn}`;
  const canonical = currentLocale === DEFAULT_LOCALE ? urlDe : urlEn;

  // A switched-off language must not be offered as an alternate: the hreflang
  // would otherwise point to a URL that redirects back to the German version
  // via 307 — a self-reference that search engines treat as an error. As soon
  // as `ENABLED_LOCALES` contains English again, the entry comes back on its
  // own.
  const englishIsLive = ENABLED_LOCALES.includes('en');

  return {
    canonical,
    languages: {
      de: urlDe,
      ...(englishIsLive ? { en: urlEn } : {}),
      'x-default': urlDe,
    },
  };
}

/**
 * Open Graph locale string for `metadata.openGraph.locale`.
 * Map: 'de' → 'de_DE', 'en' → 'en_US'.
 */
export function ogLocale(locale: Locale): string {
  return locale === 'de' ? 'de_DE' : 'en_US';
}

/**
 * Full absolute URL for a marketing page in a given locale.
 * Used by the per-page OG / Twitter card builder.
 */
export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path}`;
}

export { SITE_URL };
