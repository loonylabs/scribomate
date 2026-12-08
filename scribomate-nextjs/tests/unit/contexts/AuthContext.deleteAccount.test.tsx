// @vitest-environment jsdom
/**
 * What the customer is told when a deletion is refused.
 *
 * The server refuses a deletion while a refund is being processed, and the
 * refusal carries a message that is doing legal work: it names the fourteen
 * days, so the block cannot become an open-ended obstacle to Art. 17 GDPR. A
 * refusal that arrives as "[object Object]" is that same block without the
 * limit the wording provides.
 *
 * The error envelope is `{ error: { code, message } }` — an object. Handing it
 * to `new Error()` stringifies it and loses the sentence entirely. Found
 * 2026-08-02 in the Weg-3 walkthrough; the server side had been right all along.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import React from 'react';
import { AuthProvider, useAuth } from '@/lib/contexts/AuthContext';
import { apiFetch } from '@/lib/api/apiFetch';

vi.mock('@/lib/api/apiFetch', () => ({ apiFetch: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const SESSION = {
  access_token: 'token-abc',
  refresh_token: 'refresh-abc',
  expires_at: 9_999_999_999,
  token_type: 'bearer',
  user: { id: 'user-1', email: 'kunde@example.com', app_metadata: {}, user_metadata: {}, aud: 'authenticated' },
};

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESSION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithOAuth: vi.fn(),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      getUser: vi.fn().mockResolvedValue({ data: { user: SESSION.user } }),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ single: vi.fn().mockResolvedValue({ data: null, error: null }) })),
      })),
    })),
  }),
}));

vi.mock('@/lib/services/compliance.service', () => ({
  complianceService: {
    markTosPendingAcceptance: vi.fn(),
    processPendingTosAcceptance: vi.fn(),
  },
}));

const REFUSAL =
  'Ihre Erstattung wird gerade bearbeitet. Wir melden uns innerhalb von 14 Tagen; '
  + 'danach können Sie Ihr Konto löschen.';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

async function mountedAuth() {
  const { result } = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current.user).not.toBeNull());
  return result;
}

describe('AuthContext.deleteAccount — a refused deletion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes the server’s explanation through to the caller', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: REFUSAL },
      }),
    } as unknown as Response);

    const result = await mountedAuth();

    await act(async () => {
      await expect(result.current.deleteAccount()).rejects.toThrow(REFUSAL);
    });
  });

  it('falls back to a readable message when the body carries none', async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as unknown as Response);

    const result = await mountedAuth();

    await act(async () => {
      await expect(result.current.deleteAccount()).rejects.toThrow('Failed to delete account');
    });
  });
});
