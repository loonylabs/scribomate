import { test, expect } from '@playwright/test';

/**
 * Bug-Hunting E2E for the proxy header injection defense.
 *
 * The middleware forwards verified user identity to Server Components via
 * `x-proxy-user-id`, `x-proxy-user-role`, `x-proxy-user-account-status`
 * request headers. This is a SECURITY-CRITICAL trust path: if an external
 * client could supply these headers, they'd masquerade as any user.
 *
 * These tests fire fake X-Proxy-User-* headers against the running app
 * and verify the page does NOT treat the request as authenticated.
 *
 * Pairs with `tests/unit/proxy/proxy.test.ts` (which mocks Supabase and
 * tests the strip behavior in isolation). The E2E side proves the
 * defense holds end-to-end through Next.js' real middleware → page
 * pipeline.
 */

test.describe('Proxy header injection defense', () => {
  test('Fake x-proxy-user-id is stripped — anonymous landing rendered', async ({
    request,
  }) => {
    const res = await request.get('/', {
      headers: {
        'x-proxy-user-id': 'attacker-uuid-deadbeef',
        'x-proxy-user-role': 'admin',
        'x-proxy-user-account-status': 'approved',
        'accept-language': 'de',
      },
    });
    expect(res.status()).toBe(200);
    const html = await res.text();
    // An attacker-injected admin would have been redirected to /dashboard
    // by the proxy. We're still on / and see the marketing landing → strip
    // worked. The H1 of the landing is the marketing headline (DE/EN).
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?(Kinderbücher|Children)/i);
    // The waitlist banner only renders for pending users. An attacker
    // pretending to be approved/admin must NOT see it either — anonymous
    // is anonymous.
    expect(html).not.toContain('beta.bannerStatus');
  });

  test('Fake x-proxy-user-id does NOT cause a /dashboard redirect', async ({
    request,
  }) => {
    const res = await request.get('/', {
      maxRedirects: 0,
      headers: {
        'x-proxy-user-id': 'attacker-uuid',
        'x-proxy-user-role': 'admin',
        'x-proxy-user-account-status': 'approved',
        'accept-language': 'de',
      },
    });
    expect(res.status()).toBe(200);
    expect(res.headers()['location']).toBeUndefined();
  });

  test('Fake x-proxy-user-id on protected route still triggers login redirect', async ({
    request,
  }) => {
    const res = await request.get('/book-creator', {
      maxRedirects: 0,
      headers: {
        'x-proxy-user-id': 'attacker-uuid',
        'x-proxy-user-role': 'admin',
        'x-proxy-user-account-status': 'approved',
      },
    });
    // Anonymous user (after strip) on protected route → 307 to /?login=true
    expect(res.status()).toBe(307);
    const loc = res.headers()['location'] || '';
    expect(loc).toContain('login=true');
    expect(loc).toContain('returnUrl=%2Fbook-creator');
  });

  test('Fake x-proxy-user-id on protected API still returns 401', async ({
    request,
  }) => {
    const res = await request.get('/api/users/role', {
      headers: {
        'x-proxy-user-id': 'attacker-uuid',
        'x-proxy-user-role': 'admin',
        'x-proxy-user-account-status': 'approved',
      },
    });
    // /api/users/role is in PENDING_ALLOWED_API_ROUTES so pending users CAN
    // access it, but it still requires real auth (cookie). Without auth
    // cookies, the proxy returns 401 even though the fake headers say
    // "approved admin".
    expect(res.status()).toBe(401);
  });
});
