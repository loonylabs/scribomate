/**
 * Guard: the live-LLM config must resolve `@/lib/supabase/admin` to the REAL
 * module, not the unit-test mock from tests/setup.ts.
 *
 * Why: the adventure prep/build initiate routes (and story-video) are gated by
 * `requireAdmin`, whose role lookup goes through `getAdminClient()`. With the
 * mock, `single()` returns no `role`, so the gate falls back to 'user' and the
 * route answers 403 before any LLM call, no matter what
 * `ensureTestUserIsAdmin` wrote to the local DB.
 *
 * No LLM, no DB: the PostgREST call is answered by a stubbed `fetch`.
 * Run: npx vitest run -c vitest.integration-llm.config.ts <this file>
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u-admin' } }, error: null }),
    },
  })),
}));

describe('live config: admin client is not the unit-test mock', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-for-test';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getAdminClient is the real implementation', async () => {
    const { getAdminClient } = await import('@/lib/supabase/admin');
    expect(vi.isMockFunction(getAdminClient)).toBe(false);
  });

  it('requireAdmin grants a user whose DB role is admin', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ role: 'admin' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const { requireAdmin } = await import('@/lib/auth/requireAdmin');
    expect(await requireAdmin()).toBeNull();
  });
});
