/**
 * Bug-Hunting tests for getServerT / getServerLocale.
 *
 * These tests are designed to FAIL when the helper has bugs — not to
 * confirm the happy path. Every case provokes an edge condition that
 * could otherwise silently render `undefined`, `[object Object]`, or
 * the wrong locale in production.
 *
 * Scenarios covered (from docs/performance/test-strategy.md I18N-1..5):
 * - Missing cookie + missing Accept-Language → fallback to 'de'
 * - Invalid cookie values (fr, de-AT, empty, whitespace)
 * - Missing keys → fallback string or key, never undefined
 * - Keys pointing to nested objects → fallback, never [object Object]
 * - Empty / special-character keys → no crash
 * - Performance ceiling: 1000 lookups < 50ms
 */

import { describe, expect, test, vi, beforeEach } from 'vitest';

const cookiesMock = vi.fn();
const headersMock = vi.fn();

vi.mock('next/headers', () => ({
  cookies: () => cookiesMock(),
  headers: () => headersMock(),
}));

function makeStore(values: Record<string, string>) {
  return {
    get: (name: string) => (values[name] ? { value: values[name] } : undefined),
  };
}

function makeHeaders(map: Record<string, string>) {
  return {
    get: (name: string) => map[name.toLowerCase()] ?? null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getServerLocale', () => {
  test('cookie i18nextLng=de wins over Accept-Language=en', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'de' }));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'en-US,en;q=0.9' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('de');
  });

  test('cookie i18nextLng=en wins over Accept-Language=de', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'en' }));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'de-DE' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('en');
  });

  test('cookie i18nextLng=de-DE matches as de (startsWith)', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'de-DE' }));
    headersMock.mockResolvedValue(makeHeaders({}));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('de');
  });

  test('no cookie + Accept-Language=de-AT → de', async () => {
    cookiesMock.mockResolvedValue(makeStore({}));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'de-at,de;q=0.9' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('de');
  });

  test('no cookie + Accept-Language=en-US → en', async () => {
    cookiesMock.mockResolvedValue(makeStore({}));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'en-us,en;q=0.9' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('en');
  });

  test('no cookie + Accept-Language=fr → de (DACH default fallback)', async () => {
    cookiesMock.mockResolvedValue(makeStore({}));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'fr-FR' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('de');
  });

  test('no cookie + no Accept-Language header → de', async () => {
    cookiesMock.mockResolvedValue(makeStore({}));
    headersMock.mockResolvedValue(makeHeaders({}));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('de');
  });

  test('cookie value is empty string → falls through to header', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: '' }));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'en-US' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('en');
  });

  test('cookie value is whitespace → not de or en, falls through', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: ' ' }));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'en' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('en');
  });

  test('cookie value is unsupported (fr) → falls through to header', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'fr' }));
    headersMock.mockResolvedValue(makeHeaders({ 'accept-language': 'en-US' }));
    const { getServerLocale } = await import('@/lib/i18n/server');
    expect(await getServerLocale()).toBe('en');
  });
});

describe('getServerT — bug-hunt edge cases', () => {
  beforeEach(() => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'de' }));
    headersMock.mockResolvedValue(makeHeaders({}));
  });

  test('missing key with fallback → fallback returned (not undefined)', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    const result = t('totally.nonexistent.key.path', 'My Fallback');
    expect(result).toBe('My Fallback');
  });

  test('missing key without fallback → key string returned (not undefined)', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    const result = t('totally.nonexistent.key.path');
    expect(result).toBe('totally.nonexistent.key.path');
    expect(result).not.toBe(undefined);
  });

  test('key resolves to nested object → fallback (no [object Object])', async () => {
    // 'landing.marketing' is an object in landing.json, not a string
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    const result = t('landing.marketing', 'Fallback Text');
    expect(result).toBe('Fallback Text');
    expect(result).not.toContain('object');
  });

  test('empty string key → returns empty string fallback or key', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    expect(() => t('', 'fallback')).not.toThrow();
    expect(t('', 'fallback')).toBe('fallback');
  });

  test('key with only dots → no crash', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    expect(() => t('....', 'fallback')).not.toThrow();
  });

  test('key with special characters → no crash, returns key/fallback', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    expect(() => t('key with $pace$ & ümlauts', 'fb')).not.toThrow();
    expect(t('key with $pace$ & ümlauts', 'fb')).toBe('fb');
  });

  test('valid key resolves to string value', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    // landing.marketing.subheadline exists in landing.json
    const result = t('landing.marketing.subheadline', 'fallback-not-shown');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
    expect(result).not.toBe('fallback-not-shown');
  });

  test('interpolation: {{name}} replaced when present', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    const result = t('beta.bannerGreeting', { name: 'Anna' }, 'Welcome, {{name}}!');
    expect(result).toContain('Anna');
    expect(result).not.toContain('{{name}}');
  });

  test('interpolation: missing {{var}} stays as placeholder string', async () => {
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();
    // No 'name' provided; placeholder must not crash, stays literal
    const result = t('nonexistent.key', {}, 'Hello, {{name}}!');
    expect(result).toBe('Hello, {{name}}!');
  });

  test('locale switch: de cookie returns DE text, en cookie returns EN text', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'de' }));
    let { getServerT } = await import('@/lib/i18n/server');
    let t = await getServerT();
    const deResult = t('landing.marketing.subheadline', 'fallback');

    vi.resetModules();
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'en' }));
    ({ getServerT } = await import('@/lib/i18n/server'));
    t = await getServerT();
    const enResult = t('landing.marketing.subheadline', 'fallback');

    expect(deResult).not.toBe(enResult);
    expect(deResult.length).toBeGreaterThan(0);
    expect(enResult.length).toBeGreaterThan(0);
  });
});

describe('getServerT — performance ceiling', () => {
  test('1000 lookups complete in under 50ms', async () => {
    cookiesMock.mockResolvedValue(makeStore({ i18nextLng: 'de' }));
    headersMock.mockResolvedValue(makeHeaders({}));
    const { getServerT } = await import('@/lib/i18n/server');
    const t = await getServerT();

    const keys = [
      'landing.marketing.headlinePart1',
      'landing.marketing.subheadline',
      'landing.marketing.trifecta.text.title',
      'landing.marketing.cta.register',
      'common.login',
      'doesnt.exist.key',
    ];

    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      t(keys[i % keys.length], 'fb');
    }
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(50);
  });
});
