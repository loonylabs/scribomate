/**
 * Regression-guard: `/auth/callback` syncs `preferred_locale` ONLY for fresh
 * sign-ups, not on every login.
 *
 * Bug history: an earlier version called
 *   adminClient.from('user_profiles').update({preferred_locale}).eq('id', ...)
 * unconditionally on every successful OAuth callback. A returning user with
 * a stale `i18nextLng=de` cookie (from a public computer or earlier visit)
 * would have their saved EN preference reset on every Google sign-in. Fix:
 * gate the update on `created_at >= NOW() - 60s` so it only fires inside the
 * sign-up flow window. This test asserts the gate is wired correctly.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const updateChain = {
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  gte: vi.fn().mockReturnThis(),
  select: vi.fn().mockResolvedValue({ data: [], error: null }),
};

const adminClientFromSpy = vi.fn(() => updateChain);

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: adminClientFromSpy,
  }),
}));

const exchangeCodeSpy = vi.fn().mockResolvedValue({
  data: {
    session: { user: { id: 'user-uuid-123', email: 'foo@example.com' } },
  },
  error: null,
});

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { exchangeCodeForSession: exchangeCodeSpy },
  }),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  },
}));

describe('/auth/callback locale-sync gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateChain.update.mockClear().mockReturnThis();
    updateChain.eq.mockClear().mockReturnThis();
    updateChain.gte.mockClear().mockReturnThis();
    updateChain.select.mockClear().mockResolvedValue({ data: [], error: null });
  });

  async function callRoute(cookieValue: string | null) {
    const { GET } = await import('@/app/auth/callback/route');
    const url = 'http://localhost:3000/auth/callback?code=fake-code';
    const headers = new Headers();
    if (cookieValue !== null) {
      headers.set('cookie', `i18nextLng=${cookieValue}`);
    }
    // Build a minimal NextRequest-shaped object the route expects.
    const { NextRequest } = await import('next/server');
    return GET(new NextRequest(url, { headers }));
  }

  it('updates preferred_locale only when row was created within the last 60s', async () => {
    await callRoute('en');
    expect(adminClientFromSpy).toHaveBeenCalledWith('user_profiles');
    expect(updateChain.update).toHaveBeenCalledWith({ preferred_locale: 'en' });
    expect(updateChain.eq).toHaveBeenCalledWith('id', 'user-uuid-123');
    // The CRITICAL assertion: a `gte('created_at', <iso-timestamp>)` must be in the chain.
    expect(updateChain.gte).toHaveBeenCalledTimes(1);
    const [col, value] = updateChain.gte.mock.calls[0];
    expect(col).toBe('created_at');
    expect(typeof value).toBe('string');
    // ISO timestamp ~60s ago, allow generous skew tolerance.
    const skewMs = Date.now() - new Date(value).getTime();
    expect(skewMs).toBeGreaterThanOrEqual(0);
    expect(skewMs).toBeLessThan(120_000);
  });

  it('skips the update entirely when no i18nextLng cookie is present', async () => {
    await callRoute(null);
    expect(updateChain.update).not.toHaveBeenCalled();
    expect(updateChain.gte).not.toHaveBeenCalled();
  });

  it('skips the update for an invalid cookie value', async () => {
    await callRoute('fr');
    expect(updateChain.update).not.toHaveBeenCalled();
  });

  it('handles browser-style locale codes (en-US → en) via slice(0, 2)', async () => {
    // i18next-browser-languagedetector sometimes writes `en-US`/`de-DE`-style
    // codes. The slice(0, 2) intentionally normalizes those to the 2-letter
    // base. Verify the update fires with the normalized value.
    await callRoute('en-US');
    expect(updateChain.update).toHaveBeenCalledWith({ preferred_locale: 'en' });
  });
});
