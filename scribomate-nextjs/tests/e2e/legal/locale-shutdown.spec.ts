// tests/e2e/legal/locale-shutdown.spec.ts
//
// English is switched off because the mandatory legal texts do not exist in
// English, so `locale.ts` records that there must be no English ordering process and no
// English marketing pages. ENABLED_LOCALES is the switch.
//
// The marketing half is guarded elsewhere (`/en/...` → 307, locale-helper
// tests). This file guards the half that was missed until 2026-08-28: the
// pages BEHIND the login, where the ordering process actually runs and where
// no URL carries a locale, so the browser used to get to decide.
//
// Asserted on what a person sees, not on an attribute alone: a dashboard
// reading "Library / New book" is the failure this exists to catch, and it is
// indistinguishable from success in any check that only looks at `<html lang>`
// server-side.

import { test, expect } from '../fixtures/local-auth.fixture';

const APP_HOSTS = ['localhost', '127.0.0.1'] as const;

test.describe('English shutdown covers the pages behind the login', () => {
  test('an English cookie does not produce an English app', async ({
    approvedPage,
  }) => {
    // Exactly what a returning visitor carries who picked up `en` before the
    // switch was wired into the locale resolution — the case the proxy has to
    // heal rather than honour.
    await approvedPage.context().addCookies(
      APP_HOSTS.map((domain) => ({
        name: 'i18nextLng',
        value: 'en',
        domain,
        path: '/',
      })),
    );

    await approvedPage.goto('/dashboard');
    await approvedPage.waitForLoadState('networkidle');

    // 1. What the user reads. The footer renders for a user who owns a book,
    //    which the approved seed user does.
    await expect(
      approvedPage.getByRole('button', { name: 'Bibliothek' }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      approvedPage.getByRole('button', { name: 'Library' }),
    ).toHaveCount(0);

    // 2. What assistive technology and search engines read.
    await expect(approvedPage.locator('html')).toHaveAttribute('lang', 'de');

    // 3. That the stale cookie was corrected rather than merely ignored —
    //    otherwise the next request would ask the same question again.
    //
    //    Scoped to the URL actually visited: the cookie is planted on both app
    //    hosts, and the proxy can only rewrite the one it was sent. An
    //    unscoped `.find()` returns whichever came first and reports the
    //    untouched host as a failure.
    const cookies = await approvedPage
      .context()
      .cookies(approvedPage.url());
    expect(cookies.find((c) => c.name === 'i18nextLng')?.value).toBe('de');
  });
});
