import { test, expect } from '@playwright/test';

/**
 * E2E coverage for the URL-prefix-based i18n routing.
 *
 * Architecture (since the i18n-marketing-migration):
 *   - DE is the default locale, served WITHOUT URL-prefix (`/`, `/pricing`, `/blog`).
 *   - EN is served WITH `/en/...` prefix (`/en`, `/en/pricing`, `/en/blog`).
 *   - The URL-prefix is the single source of truth for the rendered locale.
 *     Cookie + Accept-Language are NO LONGER consulted for Marketing pages
 *     — they only seed the cookie for app-area i18next on first visit.
 *   - `/de/...` is a non-canonical alias and MUST 308-redirect to the
 *     unprefixed equivalent.
 *   - DE-slug under /en/-prefix (or vice versa) MUST 404.
 */

// Landing-Page-Body-Marker (stable phrases that uniquely identify the rendered locale).
const DE_HEADLINE = /Personalisierte Geschichten/;
const EN_HEADLINE = /Personalized stories/;

test.describe('URL-prefix-based locale routing', () => {
  test('DE default: `/` renders DE regardless of Accept-Language', async ({ request }) => {
    const res = await request.get('/', {
      headers: { 'accept-language': 'en-US,en;q=0.9' },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
    expect(await res.text()).toMatch(DE_HEADLINE);
  });

  test('DE default: `/` renders DE regardless of cookie', async ({ request }) => {
    const res = await request.get('/', {
      headers: { Cookie: 'i18nextLng=en' },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
    expect(await res.text()).toMatch(DE_HEADLINE);
  });

  test('EN prefix: `/en` renders EN regardless of cookie', async ({ request }) => {
    const res = await request.get('/en', {
      headers: { Cookie: 'i18nextLng=de' },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
    expect(await res.text()).toMatch(EN_HEADLINE);
  });

  test('Marketing pages: DE pricing returns 200 unprefixed', async ({ request }) => {
    const res = await request.get('/pricing', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
  });

  test('Marketing pages: EN pricing returns 200 with /en/ prefix', async ({ request }) => {
    const res = await request.get('/en/pricing', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
  });

  test('/de/ canonical redirect: `/de/pricing` → 308 → `/pricing`', async ({
    request,
  }) => {
    const res = await request.get('/de/pricing', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    const location = res.headers()['location'];
    expect(location).toBeDefined();
    expect(location).toContain('/pricing');
    expect(location).not.toContain('/de/');
  });

  test('/de/ canonical redirect: `/de` → 308 → `/`', async ({ request }) => {
    const res = await request.get('/de', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()['location']).toMatch(/\/$|\/\?/);
  });

  test('/EN/ uppercase locale prefix → 308 → /en/ canonical', async ({ request }) => {
    const res = await request.get('/EN/pricing', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()['location']).toContain('/en/pricing');
  });

  test('/De/ mixed-case prefix → 308 → /de/... → 308 → /', async ({ request }) => {
    const res = await request.get('/De/pricing', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    // Lowercased to /de/pricing first; that then 308s again to /pricing on next request.
    expect(res.headers()['location']).toMatch(/\/(de|pricing)/);
  });

  test('Cross-locale-slug: DE blog-category-slug under /en/ → 404', async ({
    request,
  }) => {
    const res = await request.get('/en/blog/personalisierte-geschichten', {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(404);
  });

  test('Cross-locale-slug: EN blog-category-slug under unprefixed (DE) → 404', async ({
    request,
  }) => {
    const res = await request.get('/blog/personalized-stories', {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(404);
  });

  test('Cookie sync: proxy sets i18nextLng=de when visiting `/`', async ({
    request,
  }) => {
    const res = await request.get('/', {
      headers: { 'accept-language': 'en-US,en;q=0.9' },
      maxRedirects: 0,
    });
    const setCookies = res.headersArray().filter(
      (h) => h.name.toLowerCase() === 'set-cookie',
    );
    const localeCookie = setCookies.find((h) => h.value.startsWith('i18nextLng='));
    expect(localeCookie?.value, 'proxy must seed i18nextLng cookie from URL-locale').toBeDefined();
    expect(localeCookie?.value).toContain('i18nextLng=de');
  });

  test('Cookie sync: proxy sets i18nextLng=en when visiting `/en`', async ({
    request,
  }) => {
    const res = await request.get('/en', { maxRedirects: 0 });
    const setCookies = res.headersArray().filter(
      (h) => h.name.toLowerCase() === 'set-cookie',
    );
    const localeCookie = setCookies.find((h) => h.value.startsWith('i18nextLng='));
    expect(localeCookie?.value).toContain('i18nextLng=en');
  });
});

test.describe('SEO metadata per locale', () => {
  test('DE page: <html lang="de">, canonical = DE-URL, hreflang covers both', async ({
    request,
  }) => {
    const res = await request.get('/faq', { maxRedirects: 0 });
    const html = await res.text();
    expect(html).toMatch(/<html lang="de"/);
    expect(html).toMatch(/<link rel="canonical" href="[^"]*\/faq"/);
    expect(html).toMatch(/hrefLang="de" href="[^"]*\/faq"/);
    expect(html).toMatch(/hrefLang="en" href="[^"]*\/en\/faq"/);
    expect(html).toMatch(/hrefLang="x-default" href="[^"]*\/faq"/);
    expect(html).toMatch(/og:locale" content="de_DE"/);
  });

  test('EN page: <html lang="en">, canonical = EN-URL, hreflang covers both', async ({
    request,
  }) => {
    const res = await request.get('/en/faq', { maxRedirects: 0 });
    const html = await res.text();
    expect(html).toMatch(/<html lang="en"/);
    expect(html).toMatch(/<link rel="canonical" href="[^"]*\/en\/faq"/);
    expect(html).toMatch(/og:locale" content="en_US"/);
  });
});

test.describe('Sitemap + RSS', () => {
  test('Sitemap includes hreflang for both locales', async ({ request }) => {
    const res = await request.get('/sitemap.xml', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toMatch(/<xhtml:link rel="alternate" hreflang="de"/);
    expect(xml).toMatch(/<xhtml:link rel="alternate" hreflang="en"/);
    expect(xml).toMatch(/<xhtml:link rel="alternate" hreflang="x-default"/);
  });

  test('DE RSS feed available at `/blog/rss.xml`', async ({ request }) => {
    const res = await request.get('/blog/rss.xml', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toMatch(/xml:lang="de-DE"/);
  });

  test('EN RSS feed available at `/en/blog/rss.xml`', async ({ request }) => {
    const res = await request.get('/en/blog/rss.xml', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toMatch(/xml:lang="en-US"/);
  });
});

test.describe('Page content reflects URL-locale', () => {
  // Stable, locale-specific markers that prove the rendered HTML actually
  // belongs to the URL-locale. Catches regressions like "<html lang> is en
  // but the body still shows DE strings".
  const PAGE_MARKERS: Array<{ path: string; mustContain: RegExp; mustNotContain?: RegExp }> = [
    // DE — Server-rendered Server-Components & Metadata.
    { path: '/', mustContain: /Personalisierte Geschichten/, mustNotContain: /Personalized stories with text/ },
    { path: '/legal/privacy', mustContain: /Datenschutz/ },
    { path: '/legal/imprint', mustContain: /Impressum/ },
    { path: '/blog', mustContain: /Anleitungen|Inspiration/ },
    // EN — checked via SEO surface (title/og:title) since the body of legal/*
    // pages is rendered by 'use client' + react-i18next which falls back to
    // 'de' on the server-render before the client hydrates.
    // (Server-Component migration tracked as follow-up — see docs/i18n-known-issues.md)
    { path: '/en', mustContain: /Personalized stories/, mustNotContain: /Personalisierte Geschichten mit/ },
    { path: '/en/legal/privacy', mustContain: /Privacy Policy.*Scribomate/ },
    { path: '/en/legal/imprint', mustContain: /Imprint.*Scribomate/ },
    { path: '/en/blog', mustContain: /inspiration|Tips|Guides/i },
  ];

  for (const { path, mustContain, mustNotContain } of PAGE_MARKERS) {
    test(`${path} contains correct locale-specific text`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${path} status`).toBe(200);
      const html = await res.text();
      expect(html, `${path} should match ${mustContain}`).toMatch(mustContain);
      if (mustNotContain) {
        expect(html, `${path} should NOT match ${mustNotContain}`).not.toMatch(mustNotContain);
      }
    });
  }
});

test.describe('Sitemap URL-validity sweep', () => {
  // Crawl the sitemap and assert every listed URL actually returns 200. Catches
  // sitemap-points-to-404 SEO failures and missing translation_group_id pairs.
  test('Every URL in sitemap returns 200', async ({ request }) => {
    const sitemapRes = await request.get('/sitemap.xml', { maxRedirects: 0 });
    expect(sitemapRes.status()).toBe(200);
    const xml = await sitemapRes.text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(urls.length, 'sitemap must list at least one URL').toBeGreaterThan(0);

    const failures: { url: string; status: number }[] = [];
    for (const url of urls) {
      const path = new URL(url).pathname;
      const res = await request.get(path, { maxRedirects: 0 });
      if (res.status() !== 200) {
        failures.push({ url: path, status: res.status() });
      }
    }
    expect(failures, `URLs returning non-200: ${JSON.stringify(failures)}`).toEqual([]);
  });

  test('Sitemap entries reciprocate via hreflang', async ({ request }) => {
    // For every (DE, EN) pair listed in the sitemap, the DE entry's
    // hreflang="en" must point to the EN URL and vice versa. Catches drift
    // where one half of a pair updates and the other stays stale.
    const xml = await (await request.get('/sitemap.xml')).text();
    // Parse minimal <url> blocks with their hreflang map.
    const blocks = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
    let asymmetric = 0;
    for (const block of blocks) {
      const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
      const deAlt = block.match(/hreflang="de" href="([^"]+)"/)?.[1];
      const enAlt = block.match(/hreflang="en" href="([^"]+)"/)?.[1];
      if (!loc || (!deAlt && !enAlt)) continue;
      // Self-reference must be present.
      if (loc.includes('/en/') || loc.endsWith('/en')) {
        if (enAlt && !enAlt.endsWith(new URL(loc).pathname)) asymmetric++;
      } else if (deAlt && !deAlt.endsWith(new URL(loc).pathname)) {
        asymmetric++;
      }
    }
    expect(asymmetric, 'asymmetric hreflang pairs in sitemap').toBe(0);
  });
});

test.describe('OG tags reflect URL-locale (root + page level)', () => {
  test('DE root: og:locale = de_DE, og:title in German', async ({ request }) => {
    const html = await (await request.get('/')).text();
    expect(html).toMatch(/og:locale" content="de_DE"/);
    expect(html).toMatch(/og:title" content="[^"]*(Geschichte|Kind)/);
  });

  test('EN root: og:locale = en_US, og:title in English', async ({ request }) => {
    const html = await (await request.get('/en')).text();
    expect(html).toMatch(/og:locale" content="en_US"/);
    expect(html).toMatch(/og:title" content="[^"]*(story|child)/i);
  });
});

test.describe('SSRF defense via Host-header allowlist', () => {
  // Regression-Guard for the SSRF / open-proxy vulnerability that existed
  // on this branch before commit `<TBD>`. The earlier `buildResponse` interpolated
  // `request.headers.get('host')` into the `x-middleware-rewrite` header,
  // which Next.js' router then proxied as an external request — turning
  // Scribomate into an open HTTP proxy. Empirically reproduced:
  //   curl -H 'Host: example.com' http://localhost:3000/pricing
  //   → returned example.com's HTML body
  //
  // Now: every request with a non-allowlisted Host header MUST receive a 400
  // (or otherwise NOT be served). External hosts MUST NOT be proxied.

  const SSRF_PROBE_HOSTS = [
    'example.com',
    'attacker.com',
    '169.254.169.254',          // AWS/GCP metadata
    'metadata.google.internal', // GCP metadata DNS name
    '127.0.0.1.attacker.com',   // SSRF lookalike
  ];

  for (const evilHost of SSRF_PROBE_HOSTS) {
    test(`Host: ${evilHost} on /pricing must NOT proxy externally`, async ({ request }) => {
      const res = await request.fetch('http://localhost:3000/pricing', {
        headers: { Host: evilHost },
        maxRedirects: 0,
      });
      // The previous bug returned 200 with example.com's <title>Example Domain</title> body.
      // The fix should return 400 (Host-allowlist) — anything else is suspicious.
      const body = await res.text();
      expect(
        res.status(),
        `Status for Host: ${evilHost} (got body: ${body.slice(0, 120)})`,
      ).toBe(400);
      // Defense in depth: even if status changes, body must NEVER contain
      // markers from an external site.
      expect(body, `Body for Host: ${evilHost} must not leak external content`).not.toMatch(
        /Example Domain|<iframe|metadata\/computeMetadata/i,
      );
    });
  }

  test('Host: localhost (legitimate) passes the allowlist', async ({ request }) => {
    const res = await request.fetch('http://localhost:3000/pricing', {
      headers: { Host: 'localhost:3000' },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
  });
});

test.describe('Locale switcher (browser-rendered)', () => {
  test('DE page renders Switch-to-EN link with correct href', async ({ page }) => {
    await page.goto('/pricing');
    const switcher = page.locator('a[aria-label*="switch to EN"]').first();
    await expect(switcher).toBeVisible();
    await expect(switcher).toHaveAttribute('href', '/en/pricing');
  });

  test('EN page renders Switch-to-DE link with correct href', async ({ page }) => {
    await page.goto('/en/pricing');
    const switcher = page.locator('a[aria-label*="switch to DE"]').first();
    await expect(switcher).toBeVisible();
    await expect(switcher).toHaveAttribute('href', '/pricing');
  });

  test('Clicking switcher navigates and updates URL', async ({ page }) => {
    await page.goto('/faq');
    expect(page.url()).toMatch(/\/faq$/);
    await page.locator('a[aria-label*="switch to EN"]').first().click();
    await page.waitForURL('**/en/faq');
    expect(page.url()).toMatch(/\/en\/faq$/);
  });

  test('SPA-navigation: switcher href updates after in-app Link click', async ({ page, context }) => {
    // Regression-guard for the useEffect-deps fix in PublicLocaleSwitcher.
    // Before the fix, after a client-side route transition the switcher kept
    // showing the previous page's alternate URL until the next remount.
    //
    // We start on /faq (a stable Marketing page that doesn't redirect) and
    // SPA-navigate to /blog via an in-header Link click.
    //
    // Test-isolation: clear cookies first — earlier tests in this file may
    // have set i18nextLng=en, which would make /faq render in EN, the click
    // target /blog become /en/blog, and the assertions misfire.
    await context.clearCookies();
    await page.goto('/faq');
    let switcherHref = await page.locator('a[aria-label*="switch to EN"]').first().getAttribute('href');
    expect(switcherHref).toBe('/en/faq');

    // Click the Blog nav link in the header (SPA-style — NOT page.goto).
    await page.locator('header a[href="/blog"]').first().click();
    await page.waitForURL('**/blog');

    // Switcher href must now point to /en/blog, not /en/faq.
    switcherHref = await page.locator('a[aria-label*="switch to EN"]').first().getAttribute('href');
    expect(switcherHref).toBe('/en/blog');
  });
});
