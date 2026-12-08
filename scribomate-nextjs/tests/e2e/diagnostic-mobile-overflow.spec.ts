/**
 * Diagnostic: Mobile Horizontal Overflow Inspector
 *
 * Interactive diagnostic tool (not a regular E2E test).
 *
 * Purpose:
 *   Reproduce mobile-only horizontal cut-off bugs by measuring scrollWidth vs
 *   clientWidth on every ancestor of a target element. Identifies which
 *   container is actually overflowing the viewport.
 *
 * Usage:
 *   npx playwright test tests/e2e/diagnostic-mobile-overflow.spec.ts --headed
 *
 *   Uses SYSTEM Chrome (channel: 'chrome') — not Playwright-bundled Chromium —
 *   because Google OAuth blocks the bundled browser as "not secure".
 *
 *   1. Real Chrome opens in Pixel-5-like mobile emulation mode (paused)
 *   2. Log in manually via Google OAuth in the browser window
 *   3. Navigate to the problematic page (e.g. /whiteboard)
 *   4. Reproduce the state (send a message, etc.)
 *   5. Click "Resume" in the Playwright Inspector
 *   6. Read the diagnostic report in the terminal
 *
 * Customize TARGET_SELECTOR below for other pages/components.
 */

import { test, devices } from '@playwright/test';

// Use real system Chrome (Google OAuth blocks bundled Chromium as "insecure").
// Pixel-5 device descriptor gives us Android viewport, DPR, touch, and UA hints.
// We strip the `defaultBrowserType: 'chromium'` and force channel: 'chrome'.
test.use({
  ...devices['Pixel 5'],
  channel: 'chrome',
});

// Selector for the element whose ancestor chain we want to inspect.
// Default: the first chat message bubble. Override via env:
//   TARGET_SELECTOR='.my-class' npx playwright test ...
const TARGET_SELECTOR =
  process.env.TARGET_SELECTOR ??
  '[class*="rounded-2xl"][class*="p-4"]';

test('diagnostic: measure mobile overflow chain', async ({ page }) => {
  test.setTimeout(10 * 60_000); // 10 min for manual login + navigation

  await page.goto('/');

  console.log('\n════════════════════════════════════════════════════════════');
  console.log('  MOBILE OVERFLOW DIAGNOSTIC');
  console.log('════════════════════════════════════════════════════════════');
  console.log('  1. Log in via Google OAuth in the browser window');
  console.log('  2. Navigate to the problematic page (e.g. /whiteboard)');
  console.log('  3. Reproduce the state (send a message so a bubble renders)');
  console.log('  4. Click "Resume" in the Playwright Inspector');
  console.log(`  Target selector: ${TARGET_SELECTOR}`);
  console.log('════════════════════════════════════════════════════════════\n');

  await page.pause();

  const report = await page.evaluate((selector) => {
    const target = document.querySelector(selector);
    if (!target) return { error: `No element found for selector: ${selector}` };

    const viewport = {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      docClientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      bodyClientWidth: document.body.clientWidth,
      dpr: window.devicePixelRatio,
    };

    const chain: Array<{
      depth: number;
      tag: string;
      id: string;
      classes: string;
      rectLeft: number;
      rectRight: number;
      rectWidth: number;
      clientWidth: number;
      scrollWidth: number;
      overflowPx: number;
      overflowX: string;
      minWidth: string;
      width: string;
      display: string;
      position: string;
      flex: string;
      exceedsViewport: boolean;
    }> = [];

    let el: Element | null = target;
    let depth = 0;
    while (el && depth < 30) {
      const he = el as HTMLElement;
      const r = he.getBoundingClientRect();
      const cs = window.getComputedStyle(he);
      const overflowPx = he.scrollWidth - he.clientWidth;
      chain.push({
        depth,
        tag: he.tagName,
        id: he.id || '',
        classes: (he.className?.toString?.() ?? '').slice(0, 140),
        rectLeft: Math.round(r.left),
        rectRight: Math.round(r.right),
        rectWidth: Math.round(r.width),
        clientWidth: he.clientWidth,
        scrollWidth: he.scrollWidth,
        overflowPx,
        overflowX: cs.overflowX,
        minWidth: cs.minWidth,
        width: cs.width,
        display: cs.display,
        position: cs.position,
        flex: cs.flex,
        exceedsViewport: r.right > window.innerWidth + 0.5,
      });
      el = he.parentElement;
      depth++;
    }

    return { viewport, chain };
  }, TARGET_SELECTOR);

  console.log('\n════════════════════════════════════════════════════════════');
  console.log('  DIAGNOSTIC REPORT');
  console.log('════════════════════════════════════════════════════════════');
  console.log(JSON.stringify(report, null, 2));
  console.log('════════════════════════════════════════════════════════════\n');

  if ('chain' in report) {
    console.log('  SUMMARY (suspects with overflowPx > 0 or exceedsViewport):');
    const suspects = report.chain!.filter(
      (c) => c.overflowPx > 0 || c.exceedsViewport,
    );
    if (suspects.length === 0) {
      console.log('    None — no measurable horizontal overflow on this chain.');
    } else {
      for (const s of suspects) {
        console.log(
          `    [depth ${s.depth}] <${s.tag.toLowerCase()}> ` +
            `scrollW=${s.scrollWidth} clientW=${s.clientWidth} ` +
            `overflow=${s.overflowPx}px ` +
            `rectRight=${s.rectRight} (viewport=${report.viewport!.innerWidth}) ` +
            `overflowX=${s.overflowX} minWidth=${s.minWidth}`,
        );
        console.log(`        classes: ${s.classes}`);
      }
    }
    console.log('════════════════════════════════════════════════════════════\n');
  }
});
