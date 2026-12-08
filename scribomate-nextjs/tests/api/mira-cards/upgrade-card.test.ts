/**
 * /api/mira-cards/upgrade-card — mocked tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createClient } from '@/lib/supabase/server';
import { POST } from '@/app/api/mira-cards/upgrade-card/route';

const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function makeReq(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/mira-cards/upgrade-card', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

function makeMockClient(opts: {
  user?: { id: string } | null;
  rpcResult?: unknown;
}) {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: opts.user === undefined ? { id: userId } : opts.user },
      })),
    },
    rpc: vi.fn(async () => ({ data: opts.rpcResult ?? null, error: null })),
  };
}

describe('POST /api/mira-cards/upgrade-card', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects invalid body (missing fields)', async () => {
    const res = await POST(makeReq({}));
    expect(res.status).toBe(400);
  });

  it('rejects invalid upgrade flag (not in {1,2,4})', async () => {
    const res = await POST(makeReq({ cardId: 'hero-dragon', upgradeFlag: 3 }));
    expect(res.status).toBe(400);
  });

  it('returns 401 when no user', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient({ user: null }) as never);
    const res = await POST(makeReq({ cardId: 'hero-dragon', upgradeFlag: 1 }));
    expect(res.status).toBe(401);
  });

  it('passes through RPC success result', async () => {
    const successPayload = {
      success: true,
      new_upgrade_level: 1,
      dust_spent: 50,
      dust_remaining: 150,
    };
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ rpcResult: successPayload }) as never,
    );
    const res = await POST(makeReq({ cardId: 'hero-dragon', upgradeFlag: 1 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(successPayload);
  });

  it('surfaces RPC insufficient_dust error_code', async () => {
    const errPayload = {
      success: false,
      error_code: 'insufficient_dust',
      message: 'Nicht genug Zauberstaub.',
      dust_required: 100,
      dust_remaining: 47,
    };
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ rpcResult: errPayload }) as never,
    );
    const res = await POST(makeReq({ cardId: 'hero-dragon', upgradeFlag: 2 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.error_code).toBe('insufficient_dust');
  });

  it('surfaces RPC card_not_owned error_code', async () => {
    const errPayload = {
      success: false,
      error_code: 'card_not_owned',
      message: 'Diese Karte besitzt du noch nicht.',
    };
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ rpcResult: errPayload }) as never,
    );
    const res = await POST(makeReq({ cardId: 'hero-unicorn', upgradeFlag: 1 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.error_code).toBe('card_not_owned');
  });
});
