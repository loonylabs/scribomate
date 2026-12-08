// tests/e2e/security/beta-guard.spec.ts
// Two gates guard these pages, and they are not the same gate:
//
//   BetaGuard  — pending users see the waitlist screen (client-side wrapper)
//   Admin gate — non-admins are redirected to /dashboard (proxy.ts, 8875892f0)
//
// The admin gate runs FIRST, in the proxy, so on an admin-only page a pending
// user never reaches BetaGuard at all. Asserting "no waitlist text" on those
// pages therefore proves nothing — /dashboard has no waitlist text either.
// That is what this file used to do for /book-creator; it now asserts where
// the user actually lands.

import { test, expect, TEST_BOOKS } from '../fixtures/local-auth.fixture';

// Pages protected by BetaGuard alone (pending users should see the waitlist)
const GATED_PAGES = [
  '/mode-type-selection',
  '/credit-packages',
];

// Pages NOT gated by BetaGuard (pending users should access normally)
const UNGATED_PAGES = [
  '/settings',
  '/channels',
];

// Pages behind the admin gate in proxy.ts — ADMIN_ONLY_PAGES there.
// Keep this list in sync with that constant.
const ADMIN_ONLY_PAGES = [
  '/book-creator',
  '/section-creator',
  '/whiteboard/extraction',
];

// Routes used exclusively by the Section Creator — ADMIN_ONLY_API_ROUTES.
const ADMIN_ONLY_API = '/api/ai/section-wizard/beats/initiate';

// ---------------------------------------------------------------------------
// Pending User: Blocked by BetaGuard
// ---------------------------------------------------------------------------
test.describe('BetaGuard: Pending User Blocked', () => {
  for (const path of GATED_PAGES) {
    test(`pending user sees Waitlist on ${path}`, async ({ pendingPage }) => {
      await pendingPage.goto(path);
      await pendingPage.waitForLoadState('networkidle');

      // BetaGuard renders "Welcome to Scribomate!" for pending users
      const waitlistVisible = await pendingPage
        .getByText('Welcome to Scribomate!')
        .isVisible({ timeout: 15_000 })
        .catch(() => false);

      // Fallback: check for waitlist description text
      const waitlistDescVisible = await pendingPage
        .getByText(/on the waitlist/i)
        .isVisible({ timeout: 3_000 })
        .catch(() => false);

      expect(waitlistVisible || waitlistDescVisible).toBe(true);
    });
  }
});

// ---------------------------------------------------------------------------
// Pending User: Can Access Ungated Pages
// ---------------------------------------------------------------------------
test.describe('BetaGuard: Pending User Ungated Pages', () => {
  for (const path of UNGATED_PAGES) {
    test(`pending user CAN access ${path}`, async ({ pendingPage }) => {
      await pendingPage.goto(path);
      await pendingPage.waitForLoadState('networkidle');

      // Should NOT see waitlist screen
      const waitlistVisible = await pendingPage
        .getByText('Welcome to Scribomate!')
        .isVisible({ timeout: 5_000 })
        .catch(() => false);

      expect(waitlistVisible).toBe(false);
    });
  }
});

// ---------------------------------------------------------------------------
// Admin gate: non-admins are redirected, admins pass
// ---------------------------------------------------------------------------
test.describe('Admin gate: Book Creator surface', () => {
  for (const path of ADMIN_ONLY_PAGES) {
    test(`approved non-admin is redirected away from ${path}`, async ({ approvedPage }) => {
      await approvedPage.goto(path);
      await approvedPage.waitForLoadState('networkidle');

      // The assertion is the destination, not the absence of some text:
      // a wrong destination is what a missing redirect looks like.
      expect(approvedPage.url()).toContain('/dashboard');
      expect(approvedPage.url()).not.toContain(path);
    });

    test(`pending user is redirected away from ${path} too`, async ({ pendingPage }) => {
      await pendingPage.goto(path);
      await pendingPage.waitForLoadState('networkidle');

      // The proxy runs before BetaGuard, so a pending user never sees the
      // waitlist here — they are bounced by the role check first.
      expect(pendingPage.url()).toContain('/dashboard');
    });
  }

  // These two pages hold long-lived connections open (Supabase Realtime), so
  // 'networkidle' never fires on them. Wait for the document and give any
  // redirect a moment to happen instead.
  const settle = async (page: import('@playwright/test').Page, path: string) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2_000);
  };

  // A bookId is required on both pages below. Without one `useBookFromUrl`
  // ({ required: true, redirectTo: '/' }) bounces to `/`, where the proxy sends
  // an authenticated user on to /dashboard — the same destination the admin
  // gate uses. Landing on /dashboard therefore says nothing about the gate
  // unless the book is supplied, which is what these two tests are about.
  test('admin reaches /book-creator and stays there', async ({ adminPage }) => {
    await settle(adminPage, `/book-creator?bookId=${TEST_BOOKS.adminBook}`);

    expect(adminPage.url()).toContain('/book-creator');
    expect(adminPage.url()).not.toContain('/dashboard');

    const waitlistVisible = await adminPage
      .getByText('Welcome to Scribomate!')
      .isVisible({ timeout: 5_000 })
      .catch(() => false);
    expect(waitlistVisible).toBe(false);
  });

  test('the whiteboard stays open to a non-admin', async ({ approvedPage }) => {
    // Guards the blast radius: only the extraction screen is gated, not the
    // workflow that every normal user depends on.
    await settle(
      approvedPage,
      `/whiteboard/conversation?bookId=${TEST_BOOKS.approvedBook}`,
    );

    expect(approvedPage.url()).toContain('/whiteboard');
    expect(approvedPage.url()).not.toContain('/dashboard');
  });
});

// ---------------------------------------------------------------------------
// Admin gate: exclusive API routes
// ---------------------------------------------------------------------------
test.describe('Admin gate: Section Wizard routes', () => {
  test('non-admin gets 403 ADMIN_ONLY, not a redirect', async ({ approvedPage }) => {
    const res = await approvedPage.request.post(ADMIN_ONLY_API, {
      data: {},
      failOnStatusCode: false,
    });

    expect(res.status()).toBe(403);
    const body = await res.json().catch(() => ({}));
    expect(body?.error?.code).toBe('ADMIN_ONLY');
  });

  test('admin passes the gate and is stopped by validation instead', async ({ adminPage }) => {
    // An empty body is invalid, so 400 is the proof that the request got past
    // the gate and reached the route — 403 would mean it did not.
    const res = await adminPage.request.post(ADMIN_ONLY_API, {
      data: {},
      failOnStatusCode: false,
    });

    expect(res.status()).not.toBe(403);
    expect(res.status()).toBe(400);
  });

  test('a shared entity route stays open to a non-admin', async ({ approvedPage }) => {
    // The whiteboard, World Editor and Series Manager share these — gating
    // them would break normal users.
    const res = await approvedPage.request.post('/api/ai/character/create/initiate', {
      data: {},
      failOnStatusCode: false,
    });

    expect(res.status()).not.toBe(403);
  });
});
