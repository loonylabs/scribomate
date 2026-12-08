/**
 * Unit tests for src/lib/seo/hreflang.ts.
 *
 * Ensures that `buildAlternates` generates the right URLs for DE/EN/x-default
 * and that `canonical` matches the current page locale.
 *
 * **English is switched off** (`ENABLED_LOCALES`), which is why the en entry
 * is missing. That is not a detail of the test but the point: an hreflang to
 * a URL that redirects back to the German version via 307 refers to itself —
 * search engines treat that as an error. The last test here pins down that
 * the entry comes back as soon as the language is served again.
 */
import { describe, expect, it, vi } from 'vitest';
import { buildAlternates, ogLocale } from '@/lib/seo/hreflang';

const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://scribomate.ai').replace(/\/$/, '');

describe('buildAlternates', () => {
  it('emits canonical = DE-URL when current locale is de', () => {
    const result = buildAlternates({
      pathDe: '/pricing',
      pathEn: '/en/pricing',
      currentLocale: 'de',
    });
    expect(result.canonical).toBe(`${SITE_URL}/pricing`);
    expect(result.languages.de).toBe(`${SITE_URL}/pricing`);
    expect(result.languages.en).toBeUndefined();
    expect(result.languages['x-default']).toBe(`${SITE_URL}/pricing`);
  });

  it('emits canonical = EN-URL when current locale is en', () => {
    const result = buildAlternates({
      pathDe: '/pricing',
      pathEn: '/en/pricing',
      currentLocale: 'en',
    });
    expect(result.canonical).toBe(`${SITE_URL}/en/pricing`);
    expect(result.languages.de).toBe(`${SITE_URL}/pricing`);
    expect(result.languages.en).toBeUndefined();
    expect(result.languages['x-default']).toBe(`${SITE_URL}/pricing`);
  });

  it('handles locale-specific blog category slugs', () => {
    const result = buildAlternates({
      pathDe: '/blog/personalisierte-geschichten',
      pathEn: '/en/blog/personalized-stories',
      currentLocale: 'de',
    });
    expect(result.canonical).toBe(`${SITE_URL}/blog/personalisierte-geschichten`);
    expect(result.languages.en).toBeUndefined();
  });

  it('always uses DE as x-default, regardless of current locale', () => {
    const de = buildAlternates({
      pathDe: '/faq',
      pathEn: '/en/faq',
      currentLocale: 'de',
    });
    const en = buildAlternates({
      pathDe: '/faq',
      pathEn: '/en/faq',
      currentLocale: 'en',
    });
    expect(de.languages['x-default']).toBe(en.languages['x-default']);
    expect(de.languages['x-default']).toBe(`${SITE_URL}/faq`);
  });
});

describe('ogLocale', () => {
  it('maps de → de_DE', () => {
    expect(ogLocale('de')).toBe('de_DE');
  });

  it('maps en → en_US', () => {
    expect(ogLocale('en')).toBe('en_US');
  });
});

describe('buildAlternates, wenn Englisch wieder ausgeliefert wird', () => {
  it('nimmt den en-Eintrag zurück in die Alternativen auf', async () => {
    // Proof that the switch-off is a switch and not a removal: with both
    // languages in ENABLED_LOCALES the hreflang is back, without anything in
    // this file having to change.
    vi.resetModules();
    vi.doMock('@/lib/i18n/locale', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@/lib/i18n/locale')>()),
      ENABLED_LOCALES: ['de', 'en'] as const,
    }));

    const { buildAlternates: withEnglish } = await import('@/lib/seo/hreflang');
    const result = withEnglish({
      pathDe: '/pricing',
      pathEn: '/en/pricing',
      currentLocale: 'de',
    });

    expect(result.languages.en).toBe(`${SITE_URL}/en/pricing`);
    expect(result.languages.de).toBe(`${SITE_URL}/pricing`);

    vi.doUnmock('@/lib/i18n/locale');
    vi.resetModules();
  });
});
