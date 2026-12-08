/**
 * POST /api/judy/cache — increment goes through the service-role client.
 *
 * `increment_judy_cache` is SECURITY DEFINER and, since the 2026-10-15
 * privilege lockdown, has no EXECUTE grant for browser roles. Calling it via
 * the user-session client returns "permission denied" (500). The route must
 * authenticate the caller itself and then call the RPC with the service role.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const userRpc = vi.fn();
const serviceRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    rpc: userRpc,
  })),
}));

vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: () => ({ rpc: serviceRpc }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { POST } from '@/app/api/judy/cache/route';

function post(body: unknown) {
  return new NextRequest('http://localhost/api/judy/cache', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/judy/cache', () => {
  beforeEach(() => {
    userRpc.mockReset();
    serviceRpc.mockReset();
    serviceRpc.mockResolvedValue({ data: null, error: null });
    userRpc.mockResolvedValue({
      data: null,
      error: { message: 'permission denied for function increment_judy_cache' },
    });
  });

  it('increments via the service client for the authenticated user', async () => {
    const res = await POST(post({ ruleId: 'rule-a' }));
    expect(res.status).toBe(200);
    expect(serviceRpc).toHaveBeenCalledWith('increment_judy_cache', {
      p_user_id: 'user-1',
      p_rule_id: 'rule-a',
    });
    expect(userRpc).not.toHaveBeenCalled();
  });

  it('rejects a foreign userId without touching the database', async () => {
    const res = await POST(post({ userId: 'someone-else', ruleId: 'rule-a' }));
    expect(res.status).toBe(403);
    expect(serviceRpc).not.toHaveBeenCalled();
  });
});
