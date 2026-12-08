/**
 * /api/mira-cards/tonight/initiate — mocked tests
 *
 * Focus on validation + book-creation branches + the seed/Lore-Injection wiring.
 * The actual pipeline run is mocked through whiteboardAgentPipelineOrchestrator.handle().
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator', () => ({
  whiteboardAgentPipelineOrchestrator: {
    handle: vi.fn(
      async () =>
        new Response(
          JSON.stringify({ success: true, jobId: 'mock-job-id', status: 'pending', estimatedCredits: 10 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ),
  },
}));
vi.mock('@/lib/services/miraCards/miraSeedDispatch', async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    '@/lib/services/miraCards/miraSeedDispatch',
  );
  return {
    ...actual,
    createMiraBook: vi.fn(async () => 'new-book-uuid'),
    persistMiraSeedToBookData: vi.fn(async () => undefined),
    updateLastKidInfo: vi.fn(async () => undefined),
  };
});
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createClient } from '@/lib/supabase/server';
import { persistMiraSeedToBookData } from '@/lib/services/miraCards/miraSeedDispatch';
import { POST } from '@/app/api/mira-cards/tonight/initiate/route';
import cardsData from '@/lib/data/mira-cards/cards.json';

const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ALL_CARD_IDS: string[] = (cardsData as { cards: Array<{ id: string }> }).cards.map(
  (c) => c.id,
);

function makeReq(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/mira-cards/tonight/initiate', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

interface ClientOpts {
  ownedCardIds?: string[];
}

function makeAuthedClient(opts: ClientOpts = {}) {
  const owned = (opts.ownedCardIds ?? []).map((id) => ({ card_id: id }));
  return {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: userId } } })),
    },
    from: vi.fn((table: string) => {
      if (table === 'user_mira_cards') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(async () => ({ data: owned, error: null })),
          })),
        };
      }
      throw new Error(`Unexpected table queried in test: ${table}`);
    }),
  };
}

const validBody = {
  mode: 'tonight' as const,
  tonight: { pitchId: 'lina-dragon-laugh' },
  childName: 'Marit',
  childAge: 6,
  bookLanguage: 'de' as const,
};

function lastPersistedDerivedPitch(): string {
  const calls = vi.mocked(persistMiraSeedToBookData).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  return calls.at(-1)![2] as string;
}

function lastPersistedSeed(): { tonight?: { injectedCardId?: string } } {
  const calls = vi.mocked(persistMiraSeedToBookData).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  return calls.at(-1)![1] as { tonight?: { injectedCardId?: string } };
}

describe('POST /api/mira-cards/tonight/initiate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 401 without user', async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn(async () => ({ data: { user: null } })) },
    } as never);
    const res = await POST(makeReq(validBody));
    expect(res.status).toBe(401);
  });

  it('rejects invalid MiraSeed (missing tonight payload)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(makeReq({ ...validBody, tonight: undefined }));
    expect(res.status).toBe(400);
  });

  it('rejects mode mismatch (mode=builder with tonight payload)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(makeReq({ ...validBody, mode: 'builder' }));
    expect(res.status).toBe(400);
  });

  it('returns 404 for unknown pitchId', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(
      makeReq({ ...validBody, tonight: { pitchId: 'not-a-real-pitch' } }),
    );
    expect(res.status).toBe(404);
  });

  it('proxies to whiteboardAgentPipelineOrchestrator on happy path', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(makeReq(validBody));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.jobId).toBe('mock-job-id');
  });

  it('produces a structured seed with per-archetype blocks (1/2/3/4/5)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    await POST(makeReq(validBody));
    const text = lastPersistedDerivedPitch();
    expect(text).toContain('[BLOCK 1] Erzähl-Auftrag');
    expect(text).toContain('[BLOCK 2] Kern-Setup');
    expect(text).toContain('[BLOCK 3] Begleit-Hauptfigur');
    expect(text).toContain('[BLOCK 4] Welt & Schauplatz');
    expect(text).toContain('[BLOCK 5] Auslöser & Konflikt');
  });

  it('emits the ‼️ WICHTIG block AT THE TOP when freeformPrompt is set', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    await POST(
      makeReq({
        ...validBody,
        tonight: { pitchId: 'lina-dragon-laugh', freeformPrompt: 'Mit Mondlicht zum Ende.' },
      }),
    );
    const text = lastPersistedDerivedPitch();
    expect(text).toContain('WICHTIG');
    const wIdx = text.indexOf('WICHTIG');
    const block1Idx = text.indexOf('[BLOCK 1]');
    expect(wIdx).toBeLessThan(block1Idx);
    expect(text).toContain('Mit Mondlicht zum Ende.');
  });

  it('injects a Lore-Schimmer card (BLOCK 8) for a default-owned user', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient({ ownedCardIds: [] }) as never);
    await POST(makeReq(validBody));
    const text = lastPersistedDerivedPitch();
    expect(text).toContain('[BLOCK 8] Lore-Schimmer');
    const seed = lastPersistedSeed();
    expect(seed.tonight?.injectedCardId).toBeTruthy();
  });

  it('omits Lore-Schimmer when every non-chosen card is owned', async () => {
    const cast = ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'];
    const ownedAll = ALL_CARD_IDS.filter((id) => !cast.includes(id));
    vi.mocked(createClient).mockResolvedValue(
      makeAuthedClient({ ownedCardIds: ownedAll }) as never,
    );
    await POST(makeReq(validBody));
    const text = lastPersistedDerivedPitch();
    expect(text).not.toContain('[BLOCK 8]');
    const seed = lastPersistedSeed();
    expect(seed.tonight?.injectedCardId).toBeUndefined();
  });
});
