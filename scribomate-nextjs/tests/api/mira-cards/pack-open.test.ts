/**
 * /api/mira-cards/pack/open — mocked tests
 *
 * Verifies the route correctly proxies to rpc_mira_open_daily_pack and
 * surfaces the RPC's error_code in the response body.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createClient } from '@/lib/supabase/server';
import { POST } from '@/app/api/mira-cards/pack/open/route';

const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function makeMockClient(opts: {
  user?: { id: string } | null;
  rpcResult?: unknown;
  rpcError?: { message: string } | null;
}) {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: opts.user === undefined ? { id: userId } : opts.user },
      })),
    },
    rpc: vi.fn(async () => ({ data: opts.rpcResult ?? null, error: opts.rpcError ?? null })),
  };
}

describe('POST /api/mira-cards/pack/open', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when no user', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient({ user: null }) as never);
    const res = await POST();
    expect(res.status).toBe(401);
  });

  it('returns the RPC payload for a successful pack-open', async () => {
    const successPayload = {
      success: true,
      pack_id: 'pack-uuid',
      card_count: 1,
      was_wonder_day: false,
      cards: [{ card_id: 'hero-dragon', is_duplicate: false, dust_delta: 0, rarity: 'epic' }],
    };
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ rpcResult: successPayload }) as never,
    );
    const res = await POST();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(successPayload);
  });

  it('surfaces RPC error_code (already_opened_today) as-is', async () => {
    const alreadyOpenedPayload = {
      success: false,
      error_code: 'already_opened_today',
      message: 'Du hast heute schon dein Päckchen geöffnet.',
    };
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ rpcResult: alreadyOpenedPayload }) as never,
    );
    const res = await POST();
    expect(res.status).toBe(200); // route passes through; client interprets
    const body = await res.json();
    expect(body.error_code).toBe('already_opened_today');
    expect(body.success).toBe(false);
  });

  it('returns 500 on RPC error', async () => {
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ rpcError: { message: 'connection lost' } }) as never,
    );
    const res = await POST();
    expect(res.status).toBe(500);
  });
});
