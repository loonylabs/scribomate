/**
 * Unit tests for src/lib/i18n/locale.ts — the foundation of the SEO i18n migration.
 *
 * Asymmetric URL scheme:
 *   DE (default): /, /pricing, /blog, ...        — no prefix
 *   EN:           /en, /en/pricing, /en/blog     — prefix /en/
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  ENABLED_LOCALES,
  LOCALES,
  computeLocaleRewriteTarget,
  extractLocaleFromPath,
  disabledLocaleRedirect,
  isEnabledLocale,
  isLocaleSwitchingEnabled,
  isMarketingPath,
  isValidLocale,
  localizedHref,
  shouldRedirectDePrefix,
  stripLocaleFromPath,
} from '@/lib/i18n/locale';

describe('locale constants', () => {
  it('exports both supported locales', () => {
    expect(LOCALES).toEqual(['de', 'en']);
  });

  it('declares de as default', () => {
    expect(DEFAULT_LOCALE).toBe('de');
  });
});

describe('isValidLocale', () => {
  it.each(['de', 'en'])('accepts %s', (lng) => {
    expect(isValidLocale(lng)).toBe(true);
  });

  it.each(['fr', 'es', 'DE', 'EN', '', null, undefined, 42])(
    'rejects %s',
    (val) => {
      expect(isValidLocale(val)).toBe(false);
    },
  );
});

describe('extractLocaleFromPath', () => {
  it.each([
    ['/', 'de'],
    ['/pricing', 'de'],
    ['/blog/foo/bar', 'de'],
    ['/en', 'en'],
    ['/en/pricing', 'en'],
    ['/en/blog/foo/bar', 'en'],
    // No locale prefix → default
    ['/de', 'de'],
    ['/de/pricing', 'de'],
    // Edge cases the proxy may see in the wild
    ['/EN/pricing', 'en'],          // uppercase from crawlers / link-cleaners
    ['/En/pricing', 'en'],          // mixed case
    ['/en/', 'en'],                 // trailing slash
    ['/en/pricing/', 'en'],         // trailing slash on subpath
    ['//en/pricing', 'en'],         // doubled-slash from misconfigured proxies
    ['', 'de'],                     // empty
  ])('extracts %s → %s', (path, expected) => {
    expect(extractLocaleFromPath(path)).toBe(expected);
  });

  it('treats unknown first segment as default locale', () => {
    expect(extractLocaleFromPath('/fr/pricing')).toBe('de');
  });
});

describe('stripLocaleFromPath', () => {
  it.each([
    ['/en', '/'],
    ['/en/pricing', '/pricing'],
    ['/en/blog/foo/bar', '/blog/foo/bar'],
    // Idempotent: already unprefixed
    ['/', '/'],
    ['/pricing', '/pricing'],
    // /de/ is NOT stripped here — DE has no prefix by definition.
    // The proxy redirects /de/... separately via shouldRedirectDePrefix.
    ['/de/pricing', '/de/pricing'],
  ])('strips %s → %s', (input, expected) => {
    expect(stripLocaleFromPath(input)).toBe(expected);
  });
});

describe('localizedHref', () => {
  it.each([
    // DE default: no prefix
    ['/pricing', 'de', '/pricing'],
    ['/', 'de', '/'],
    ['/blog/foo', 'de', '/blog/foo'],
    // EN: Prefix
    ['/pricing', 'en', '/en/pricing'],
    ['/', 'en', '/en'],
    ['/blog/foo', 'en', '/en/blog/foo'],
    // Idempotent: strip-then-add
    ['/en/pricing', 'de', '/pricing'],
    ['/en/pricing', 'en', '/en/pricing'],
    ['/en', 'de', '/'],
    ['/en', 'en', '/en'],
  ] as const)('localizedHref(%s, %s) → %s', (path, locale, expected) => {
    expect(localizedHref(path, locale)).toBe(expected);
  });
});

describe('isMarketingPath', () => {
  it.each([
    '/',
    '/pricing',
    '/faq',
    '/blog',
    '/blog/personalisierte-geschichten',
    '/blog/personalisierte-geschichten/some-post',
    '/legal/privacy',
    '/channels',
    '/channels/classics',
    '/credit-promo',
    // Locale-prefixed versions
    '/en',
    '/en/pricing',
    '/en/blog/personalized-stories',
  ])('treats %s as marketing', (path) => {
    expect(isMarketingPath(path)).toBe(true);
  });

  it.each([
    '/dashboard',
    '/admin',
    '/login',
    '/register',
    '/api/auth',
    '/settings',
    '/book-creator',
    '/whiteboard',
    '/en/dashboard',
    '/en/login',
  ])('treats %s as non-marketing', (path) => {
    expect(isMarketingPath(path)).toBe(false);
  });
});

describe('shouldRedirectDePrefix', () => {
  it.each([
    ['/de', '/'],
    ['/de/pricing', '/pricing'],
    ['/de/blog/foo/bar', '/blog/foo/bar'],
  ])('redirects %s → %s', (input, expected) => {
    expect(shouldRedirectDePrefix(input)).toBe(expected);
  });

  it.each(['/', '/pricing', '/en', '/en/pricing', '/dashboard'])(
    'does not redirect %s',
    (input) => {
      expect(shouldRedirectDePrefix(input)).toBeNull();
    },
  );
});

describe('computeLocaleRewriteTarget', () => {
  it.each([
    ['/', '/de'],
    ['/pricing', '/de/pricing'],
    ['/blog/foo', '/de/blog/foo'],
    ['/legal/privacy', '/de/legal/privacy'],
    ['/credit-promo', '/de/credit-promo'],
  ])('rewrites unprefixed %s → %s', (input, expected) => {
    expect(computeLocaleRewriteTarget(input)).toBe(expected);
  });

  it.each([
    // Already EN-prefixed → no rewrite (Next.js matches directly)
    '/en',
    '/en/pricing',
    '/en/blog/foo',
    // /de/ is redirected in the proxy, not rewritten here
    '/de/pricing',
    // Non-marketing → no rewrite
    '/dashboard',
    '/login',
    '/api/auth',
    '/admin',
  ])('does not rewrite %s', (input) => {
    expect(computeLocaleRewriteTarget(input)).toBeNull();
  });
});

/**
 * English is switched off as long as the mandatory legal texts do not exist
 * in English: an English checkout ⇒ English withdrawal instruction and terms
 * and conditions.
 *
 * The switch is deliberately not a removal — `LOCALES`, the translation files
 * and the whole mechanism stay. That is why the last block here checks that
 * `LOCALES` is untouched: removing English from it turns the switch into a
 * one-way street.
 */
describe('abgeschaltete Sprachen', () => {
  it('liefert nur Deutsch aus', () => {
    expect(ENABLED_LOCALES).toEqual(['de']);
  });

  it('kennt Englisch weiterhin als gültige Sprache', () => {
    expect(isValidLocale('en')).toBe(true);
    expect(isEnabledLocale('en')).toBe(false);
  });

  it('behält beide Sprachen im Code — sonst wäre der Schalter ein Rückbau', () => {
    expect(LOCALES).toEqual(['de', 'en']);
  });

  it('bietet nichts zum Umschalten an', () => {
    expect(isLocaleSwitchingEnabled()).toBe(false);
  });

  it.each([
    ['/en', '/'],
    ['/en/pricing', '/pricing'],
    ['/en/blog/personalized-stories', '/blog/personalized-stories'],
    ['/en/legal/terms', '/legal/terms'],
  ])('leitet %s auf %s', (input, expected) => {
    expect(disabledLocaleRedirect(input)).toBe(expected);
  });

  it.each([
    // German is served — no redirect.
    '/',
    '/pricing',
    // Not a language prefix, just a path that happens to start that way.
    '/energie',
    '/entwurf/foo',
    // App routes unrelated to marketing.
    '/dashboard',
  ])('leitet %s nicht um', (input) => {
    expect(disabledLocaleRedirect(input)).toBeNull();
  });
});
