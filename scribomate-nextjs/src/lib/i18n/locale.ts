/**
 * Central locale definitions for the SEO i18n architecture.
 *
 * URL scheme: asymmetric.
 *   DE (default): /, /pricing, /blog, /faq, ...        — no prefix
 *   EN:           /en, /en/pricing, /en/blog, ...      — prefix /en/
 *
 * Used by:
 *   - src/proxy.ts                        (locale detection + rewrite + cookie sync)
 *   - app/(marketing)/[locale]/...        (layout, pages, generateMetadata)
 *   - PublicLocaleSwitcher                (UI toggle builds the sister URL)
 *   - src/lib/seo/hreflang.ts             (alternates.languages)
 *   - src/app/sitemap.ts                  (URLs × both locales)
 */

export const LOCALES = ['de', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'de';
export const NON_DEFAULT_LOCALES: ReadonlyArray<Locale> = LOCALES.filter(
  (l) => l !== DEFAULT_LOCALE,
);

/**
 * The languages that are actually served.
 *
 * **English is switched off**: an English checkout would require the mandatory
 * legal texts (withdrawal instruction, terms and conditions) in English as
 * well, and those do not exist yet. So there must be no English checkout and
 * no English marketing pages.
 *
 * A **switch, not a removal**: `LOCALES`, the translation files and the entire
 * i18n machinery stay untouched. Setting this list back to `['de', 'en']`
 * restores English completely — which is also why the `/en/` routes redirect
 * temporarily (307) rather than permanently.
 */
export const ENABLED_LOCALES: ReadonlyArray<Locale> = ['de'];

export function isValidLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Like `isValidLocale`, but respects the switched-off locales. */
export function isEnabledLocale(value: unknown): value is Locale {
  return isValidLocale(value) && ENABLED_LOCALES.includes(value);
}

/**
 * Whether there is anything to switch between at all.
 *
 * Read by every language switcher — the public one in the marketing area and
 * the i18next buttons in the app. With a single language the button would be
 * a switch with nothing on the other side.
 */
export function isLocaleSwitchingEnabled(): boolean {
  return ENABLED_LOCALES.length > 1;
}

/**
 * Target path when a switched-off language is requested — otherwise `null`.
 *
 * `/en/pricing` → `/pricing`, `/en` → `/`. The counterpart always exists
 * because the URL scheme is asymmetric: German runs without a prefix.
 */
export function disabledLocaleRedirect(pathname: string): string | null {
  for (const locale of NON_DEFAULT_LOCALES) {
    if (ENABLED_LOCALES.includes(locale)) continue;
    if (pathname === `/${locale}`) return '/';
    if (pathname.startsWith(`/${locale}/`)) return pathname.slice(`/${locale}`.length);
  }
  return null;
}

/**
 * Extracts the locale from a path.
 *   /en/pricing  → 'en'
 *   /pricing     → 'de' (default)
 *   /            → 'de'
 *   /en          → 'en'
 */
export function extractLocaleFromPath(pathname: string): Locale {
  const parts = pathname.split('/').filter(Boolean);
  // Case-fold the first segment so `/EN/foo` is treated like `/en/foo`.
  // Crawlers and Marketing-link-cleaners sometimes upper-case path parts.
  const first = parts[0]?.toLowerCase();
  if (first && isValidLocale(first) && first !== DEFAULT_LOCALE) {
    return first;
  }
  return DEFAULT_LOCALE;
}

/**
 * Removes a non-default locale prefix from a path.
 *   /en/pricing  → /pricing
 *   /en          → /
 *   /pricing     → /pricing  (idempotent)
 *   /de/pricing  → /de/pricing  (DE has no prefix by definition; see redirectFromDePrefix)
 */
export function stripLocaleFromPath(pathname: string): string {
  for (const locale of NON_DEFAULT_LOCALES) {
    const prefix = `/${locale}`;
    if (pathname === prefix) return '/';
    if (pathname.startsWith(`${prefix}/`)) return pathname.slice(prefix.length);
  }
  return pathname;
}

/**
 * Builds the canonical URL for a locale.
 *   localizedHref('/pricing', 'de')      → '/pricing'
 *   localizedHref('/pricing', 'en')      → '/en/pricing'
 *   localizedHref('/', 'en')             → '/en'
 *   localizedHref('/en/pricing', 'de')   → '/pricing'   (strip-then-add)
 *   localizedHref('/en/pricing', 'en')   → '/en/pricing'
 */
export function localizedHref(path: string, locale: Locale): string {
  const stripped = stripLocaleFromPath(path);
  if (locale === DEFAULT_LOCALE) return stripped;
  if (stripped === '/') return `/${locale}`;
  return `/${locale}${stripped}`;
}

/**
 * Root paths of all marketing routes that need locale routing.
 * Keep in sync with the `src/app/(marketing)/[locale]/...` structure.
 *
 * Login + auth routes are deliberately NOT included — login stays at `/login`
 * with cookie-based locale detection (UI texts via the i18next client).
 */
export const MARKETING_ROUTE_PREFIXES: ReadonlyArray<string> = [
  '/pricing',
  '/faq',
  '/about',
  '/blog',
  '/legal',
  '/channels',
  '/credit-promo',
];

/**
 * Checks whether a path belongs to the localized marketing zone.
 * Handles the locale prefix (`/en/...`) and the unprefixed default (`/pricing`).
 */
export function isMarketingPath(pathname: string): boolean {
  const stripped = stripLocaleFromPath(pathname);
  if (stripped === '/') return true;
  return MARKETING_ROUTE_PREFIXES.some(
    (prefix) => stripped === prefix || stripped.startsWith(`${prefix}/`),
  );
}

/**
 * The canonical URL never carries a `/de/` prefix. When a client requests
 * `/de/...`, it should be sent to the default variant via 301 so Google sees
 * no duplicate-content conflict.
 */
export function shouldRedirectDePrefix(pathname: string): string | null {
  if (pathname === `/${DEFAULT_LOCALE}`) return '/';
  if (pathname.startsWith(`/${DEFAULT_LOCALE}/`)) {
    return pathname.slice(`/${DEFAULT_LOCALE}`.length);
  }
  return null;
}

/**
 * Rewrite target for the default locale: `/pricing` must be rendered
 * internally as `/de/pricing` so the `[locale]` segment matches.
 *
 * Returns `null` when no rewrite is needed (e.g. because the path already
 * has a locale prefix or is not a marketing route).
 */
export function computeLocaleRewriteTarget(pathname: string): string | null {
  if (!isMarketingPath(pathname)) return null;

  // Already prefixed with a non-default locale → no rewrite (matches directly).
  for (const locale of NON_DEFAULT_LOCALES) {
    if (pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)) {
      return null;
    }
  }

  // /de/... is mapped to unprefixed via redirect (not rewrite) — that
  // happens in proxy.ts before the rewrite step.
  if (pathname === `/${DEFAULT_LOCALE}` || pathname.startsWith(`/${DEFAULT_LOCALE}/`)) {
    return null;
  }

  // Unprefixed marketing route → inject the default-locale prefix.
  if (pathname === '/') return `/${DEFAULT_LOCALE}`;
  return `/${DEFAULT_LOCALE}${pathname}`;
}
