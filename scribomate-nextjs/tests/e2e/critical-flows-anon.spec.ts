import { test, expect } from '@playwright/test';

/**
 * CRITICAL FLOWS — Anonymous (no auth setup required).
 *
 * Six smoke tests covering the manual-test priorities that don't need
 * a logged-in user. These run against the local dev server (port 3000)
 * out of the box; pass `PLAYWRIGHT_TEST_BASE_URL=http://127.0.0.1:3002`
 * (or another) to point at a prod build.
 *
 * Run with:
 *   npx playwright test tests/e2e/critical-flows-anon.spec.ts --project=chromium
 *
 * What these guard against:
 *   - the H1-as-LCP architecture quietly regressing back to client-render
 *   - `?login=true` URL contract from blog Trial-CTA links breaking
 *   - server-redirect from protected route losing the returnUrl
 *   - admin-link shortcuts landing visitors on dashboard accidentally
 *   - mobile-burger-menu / language-toggle aria contracts regressing
 */

// Dev-server route-compilation under parallel-worker load can briefly
// stall the FIRST hit on a fresh route, producing intermittent timeouts.
// The functional behavior is correct (single-test runs always pass) so
// we allow up to 2 retries — the spec assertions are unchanged.
test.describe.configure({ retries: 2 });

test.describe('Anonymous flows (no auth)', () => {
  test('Landing: H1 visible immediately (no Loader flash)', async ({ page }) => {
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);

    // The H1 must already be in the DOM at DOMContentLoaded — no JS
    // hydration required. (If this fails, the architecture has
    // regressed back to a client-rendered home page.)
    const h1 = page.locator('h1').first();
    await expect(h1).toBeVisible();
    const text = await h1.textContent();
    expect(text?.length ?? 0).toBeGreaterThan(10);

    // No spinning Loader on the page (the old "use client" home wrapped
    // its content in <Loader2 className="animate-spin" /> while waiting
    // for AuthContext.isLoading).
    await expect(page.locator('.animate-spin')).toHaveCount(0);
  });

  test('Landing: scroll-down reveals all sections (USP, ComparisonTable, TrustSection)', async ({
    page,
  }) => {
    await page.goto('/');

    // USP Trifecta — three feature h3s
    const h3s = await page.locator('h3').count();
    expect(h3s).toBeGreaterThanOrEqual(3);

    // Comparison table
    await expect(page.locator('table').first()).toBeVisible();

    // Footer (TrustSection sits above the footer)
    await expect(page.locator('footer').first()).toBeVisible();
  });

  test('Login modal: ?login=true opens modal and cleans URL', async ({ page }) => {
    await page.goto('/?login=true');

    // The login modal contains a Google sign-in button. Wait for it to
    // appear (modal hydrates client-side after page load).
    const modalGoogleBtn = page.getByRole('button', { name: /google/i });
    await expect(modalGoogleBtn).toBeVisible({ timeout: 5000 });

    // The URL is rewritten to clean state by GlobalLoginModal's effect.
    await page.waitForFunction(
      () => !window.location.search.includes('login=true'),
      { timeout: 5000 },
    );
    expect(page.url()).not.toContain('login=true');
  });

  test('Login modal: ?login=true&returnUrl is preserved in sessionStorage', async ({
    page,
  }) => {
    await page.goto('/?login=true&returnUrl=/book-creator');
    await expect(
      page.getByRole('button', { name: /google/i }),
    ).toBeVisible({ timeout: 5000 });

    // After successful login, GlobalLoginModal redirects to the return
    // URL stored in sessionStorage. We can at least verify it's stored.
    const stored = await page.evaluate(() =>
      sessionStorage.getItem('scribomate-login-return-url'),
    );
    expect(stored).toBe('/book-creator');
  });

  test('Server redirect: anonymous /book-creator → /?login=true&returnUrl=/book-creator', async ({
    request,
  }) => {
    const res = await request.get('/book-creator', { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const loc = res.headers()['location'] || '';
    expect(loc).toContain('login=true');
    expect(loc).toContain('returnUrl=%2Fbook-creator');
  });

  test('Server redirect: anonymous /whiteboard → /?login=true&returnUrl=/whiteboard', async ({
    request,
  }) => {
    const res = await request.get('/whiteboard', { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()['location'] || '').toContain(
      'returnUrl=%2Fwhiteboard',
    );
  });

  test('Pricing redirect: anonymous /pricing → /credit-promo', async ({
    page,
  }) => {
    await page.goto('/pricing');
    // The router-page redirects client-side to /credit-promo for anon
    await page.waitForURL(/\/credit-promo$/, { timeout: 10000 });
  });

  test('Mobile burger menu: opens with proper ARIA contract', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ ...iPhoneViewport() });
    const page = await ctx.newPage();
    await page.goto('/');

    // Burger button is rendered on mobile only (md:hidden breakpoint)
    const burger = page.getByRole('button', { name: /menu|menü/i }).first();
    await expect(burger).toBeVisible({ timeout: 5000 });
    await burger.click();

    // The drawer dialog must have an accessible name (Phase 7 fix:
    // role="dialog" + aria-labelledby="mobile-menu-title")
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const ariaLabel = await dialog.getAttribute('aria-label');
    const ariaLabelledBy = await dialog.getAttribute('aria-labelledby');
    expect(ariaLabel || ariaLabelledBy).toBeTruthy();

    await ctx.close();
  });
});

function iPhoneViewport() {
  return {
    viewport: { width: 390, height: 844 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  };
}
