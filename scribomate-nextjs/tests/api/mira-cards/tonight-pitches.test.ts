/**
 * /api/mira-cards/tonight/pitches — mocked tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createClient } from '@/lib/supabase/server';
import { GET } from '@/app/api/mira-cards/tonight/pitches/route';

const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function makeReq(url: string): NextRequest {
  return new NextRequest(url);
}

function makeMockClient(opts: {
  user?: { id: string } | null;
  ownedCardIds?: string[];
}) {
  const ownedRows = (opts.ownedCardIds ?? []).map((id) => ({ card_id: id }));
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: opts.user === undefined ? { id: userId } : opts.user },
      })),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(async () => ({ data: ownedRows, error: null })),
      })),
    })),
  };
}

describe('GET /api/mira-cards/tonight/pitches', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 401 without user', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient({ user: null }) as never);
    const res = await GET(makeReq('http://localhost/api/mira-cards/tonight/pitches'));
    expect(res.status).toBe(401);
  });

  it('returns up to 4 pitches with lock-status', async () => {
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({ ownedCardIds: [] }) as never,
    );
    const res = await GET(makeReq('http://localhost/api/mira-cards/tonight/pitches'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pitches.length).toBeLessThanOrEqual(4);
    expect(body.pitches.length).toBeGreaterThan(0);
    for (const p of body.pitches) {
      // Pitches no longer carry their own hero image — UI renders the
      // required-cards triptych instead. So no imageUrl field on the response.
      expect(p.imageUrl).toBeUndefined();
      expect(p.playable).toBe(false); // no cards owned
      expect(p.missingCardIds.length).toBe(3);
    }
  });

  it('marks pitch as playable when all required cards are owned', async () => {
    // Owned cards covering the lina-dragon-laugh pitch. Hero ID was renamed
    // 2026-05-27 (`hero-dragon` → `hero-dragon-borian`) — keep this in sync
    // with src/lib/data/mira-cards/pitches.json or the assertion below fires
    // stochastically (~29 % when lina ends up in the 4-of-14 random sample).
    vi.mocked(createClient).mockResolvedValue(
      makeMockClient({
        ownedCardIds: ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'],
      }) as never,
    );
    const res = await GET(
      makeReq('http://localhost/api/mira-cards/tonight/pitches?age=5'),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const linaPitch = body.pitches.find((p: { id: string }) => p.id === 'lina-dragon-laugh');
    // The pitch may or may not be in the random selection of 4; if it is, it should be playable
    if (linaPitch) {
      expect(linaPitch.playable).toBe(true);
      expect(linaPitch.missingCardIds).toEqual([]);
    }
  });

  it('filters by age range when ?age provided', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient({}) as never);
    const res = await GET(makeReq('http://localhost/api/mira-cards/tonight/pitches?age=3'));
    expect(res.status).toBe(200);
    const body = await res.json();
    for (const p of body.pitches) {
      expect(p.ageRange.min).toBeLessThanOrEqual(3);
      expect(p.ageRange.max).toBeGreaterThanOrEqual(3);
    }
  });
});
