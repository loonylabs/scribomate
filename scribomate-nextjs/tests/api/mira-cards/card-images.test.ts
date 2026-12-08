/**
 * /api/mira-cards/card-images — mocked tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/miraCards/imageUrls', () => ({
  signMiraCardImagePaths: vi.fn(async (paths: string[]) =>
    paths.map((p) => `https://supabase.local/storage/${p}?token=xyz`),
  ),
}));

import { createClient } from '@/lib/supabase/server';
import { GET } from '@/app/api/mira-cards/card-images/route';
import { getAllCards } from '@/lib/miraCards/loadCards';

const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function makeMockClient(user: { id: string } | null) {
  return {
    auth: {
      getUser: vi.fn(async () => ({ data: { user } })),
    },
  };
}

describe('GET /api/mira-cards/card-images', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 401 without user', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient(null) as never);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns signed URL map for every card', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient({ id: userId }) as never);
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { cards: Record<string, string | null> };

    const cards = getAllCards();
    expect(Object.keys(body.cards).sort()).toEqual(cards.map((c) => c.id).sort());
    // Each url contains the card's full image_path (bucket-key-based signing).
    for (const c of cards) {
      expect(body.cards[c.id]).toContain(`storage/${c.image_path}`);
    }
  });

  it('sets no-store cache header', async () => {
    vi.mocked(createClient).mockResolvedValue(makeMockClient({ id: userId }) as never);
    const res = await GET();
    expect(res.headers.get('Cache-Control')).toContain('no-store');
  });
});
