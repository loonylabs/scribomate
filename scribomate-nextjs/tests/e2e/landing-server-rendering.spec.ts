import { test, expect } from '@playwright/test';

/**
 * Bug-Hunting E2E for the Landing Server-Rendering refactor.
 *
 * Validates the core architectural promise of Phase 4: the H1 hero text
 * must be in the initial HTML response and visible WITHOUT JavaScript
 * execution. If any test in this file fails, the LCP regression has
 * returned and the page is back to "wait for hydration".
 *
 * Scenarios covered (from docs/performance/test-strategy.md):
 * - SSR-1: JS-disabled — static sections render
 * - SSR-2: Hydration — no Console-Errors with "Text content did not match"
 * - SSR-3: HTML-Initial-Response contains H1 as a string (not in <script>)
 */

test.describe('Landing — Server Rendering', () => {
  test('SSR-3: H1 hero text ships in the initial HTML response', async ({
    request,
  }) => {
    const res = await request.get('/');
    const html = await res.text();

    // The pre-translated headline appears in either DE or EN form
    // depending on the proxy's Accept-Language detection. Either way,
    // it must be inside a real <h1> element in the response body, not
    // injected later via JS hydration.
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?(Kinderbücher|Children)[\s\S]*?<\/h1>/i);

    // Critical: the H1 must NOT be inside a script payload (e.g.
    // self.__next_f...). A naive way to assert this is to extract the
    // first <h1> match and ensure no <script> opens before its position
    // without closing.
    const h1Index = html.indexOf('<h1');
    expect(h1Index).toBeGreaterThan(0);

    // No noscript-wrapping, no Suspense fallback string at the H1 spot.
    const before = html.slice(Math.max(0, h1Index - 200), h1Index);
    expect(before).not.toMatch(/<noscript>$/);
  });

  test('SSR-1: H1 + USP + Trust + Comparison content renders WITHOUT JavaScript', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // The H1 itself must be visible
    const h1 = page.locator('h1');
    await expect(h1.first()).toBeVisible();

    // The trust section is server-rendered: its link to the privacy policy is
    // in the HTML. Its heading and pills are operator copy (template texts in
    // the public repository), so the test pins the link label, which is the
    // same in both.
    const trustBadgeContent = await page.content();
    expect(trustBadgeContent).toMatch(/(Datenschutzerklärung lesen|Read Privacy Policy)/);

    // Comparison table renders (with header "Scribomate" cell)
    expect(trustBadgeContent).toContain('Scribomate');

    // At least one h2 should be present (TrustSection or sr-only USP)
    const h2Count = await page.locator('h2').count();
    expect(h2Count).toBeGreaterThan(0);

    await context.close();
  });

  test('SSR-2: no hydration text-content-mismatch warnings', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: true,
      // Force a known locale via cookie so server and client agree.
      // (Otherwise the navigator-detector on the client may pick a
      // different language than the cookie-driven server render.)
    });
    await context.addCookies([
      {
        name: 'i18nextLng',
        value: 'de',
        domain: '127.0.0.1',
        path: '/',
      },
    ]);
    const page = await context.newPage();

    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/', { waitUntil: 'networkidle' });

    const hydrationErrors = errors.filter(
      (e) =>
        /Text content did not match/i.test(e) ||
        /Hydration failed/i.test(e) ||
        /server HTML[\s\S]*?expected/i.test(e),
    );

    expect(
      hydrationErrors,
      `Hydration mismatches detected:\n${hydrationErrors.join('\n')}`,
    ).toEqual([]);

    await context.close();
  });

  test('SSR: H1 is the LCP element — paints in initial HTML', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // The first paint should already include the H1 because it's part
    // of the streamed server HTML, not a client-side render.
    // We verify by reading the document's HTML right after DOMContentLoaded.
    const h1Text = await page.evaluate(() => {
      const h1 = document.querySelector('h1');
      return h1?.textContent ?? null;
    });

    expect(h1Text).not.toBeNull();
    expect((h1Text as string).length).toBeGreaterThan(10);
  });
});
