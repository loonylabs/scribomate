/**
 * /api/mira-cards/builder/initiate — mocked tests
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
import { POST } from '@/app/api/mira-cards/builder/initiate/route';
import cardsData from '@/lib/data/mira-cards/cards.json';

const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ALL_CARD_IDS: string[] = (cardsData as { cards: Array<{ id: string }> }).cards.map(
  (c) => c.id,
);

function makeReq(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/mira-cards/builder/initiate', {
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
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: userId } } })) },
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

const validBuilderBody = {
  mode: 'builder' as const,
  builder: {
    heroId: 'hero-dragon-borian',
    settingId: 'setting-echo-wood',
    conflictId: 'conflict-lost-laugh',
  },
  childName: 'Marit',
  childAge: 6,
  bookLanguage: 'de' as const,
};

function lastPersistedDerivedPitch(): string {
  const calls = vi.mocked(persistMiraSeedToBookData).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  return calls.at(-1)![2] as string;
}

function lastPersistedSeed(): { builder?: { injectedCardId?: string } } {
  const calls = vi.mocked(persistMiraSeedToBookData).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  return calls.at(-1)![1] as { builder?: { injectedCardId?: string } };
}

describe('POST /api/mira-cards/builder/initiate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 401 without user', async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn(async () => ({ data: { user: null } })) },
    } as never);
    const res = await POST(makeReq(validBuilderBody));
    expect(res.status).toBe(401);
  });

  it('rejects invalid builder payload (missing heroId)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(
      makeReq({
        ...validBuilderBody,
        builder: { settingId: 'setting-echo-wood', conflictId: 'conflict-lost-laugh' },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects archetype prefix mismatch (heroId not prefixed hero-)', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(
      makeReq({
        ...validBuilderBody,
        builder: {
          heroId: 'setting-echo-wood',
          settingId: 'setting-echo-wood',
          conflictId: 'conflict-lost-laugh',
        },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('returns 404 for unknown cardId in valid-archetype prefix', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(
      makeReq({
        ...validBuilderBody,
        builder: {
          heroId: 'hero-nonexistent',
          settingId: 'setting-echo-wood',
          conflictId: 'conflict-lost-laugh',
        },
      }),
    );
    expect(res.status).toBe(404);
  });

  it('happy path: proxies to pipeline with deterministic concept', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(makeReq(validBuilderBody));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.jobId).toBe('mock-job-id');
  });

  it('accepts optional object + virtue + freeform extras and renders them in seed', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    const res = await POST(
      makeReq({
        ...validBuilderBody,
        builder: {
          ...validBuilderBody.builder,
          optionalObjectId: 'object-paper-boat',
          optionalVirtueId: 'virtue-courage',
          freeformPrompt: 'Eine extra Idee.',
        },
      }),
    );
    expect(res.status).toBe(200);

    const text = lastPersistedDerivedPitch();
    expect(text).toContain('Gegenstand: Faltin');
    expect(text).toContain('Tugend: Der Mut');
    expect(text).toContain('[BLOCK 6] Gegenstand');
    expect(text).toContain('[BLOCK 7] Tugend');
    expect(text).toContain('Eine extra Idee.');
    expect(text.indexOf('WICHTIG')).toBeLessThan(text.indexOf('[BLOCK 1]'));
  });

  it('produces a structured seed with per-archetype block markers', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient() as never);
    await POST(makeReq(validBuilderBody));
    const text = lastPersistedDerivedPitch();
    expect(text).toContain('[BLOCK 1] Erzähl-Auftrag');
    expect(text).toContain('[BLOCK 2] Kern-Setup');
    expect(text).toContain('[BLOCK 3] Begleit-Hauptfigur');
    expect(text).toContain('[BLOCK 4] Welt & Schauplatz');
    expect(text).toContain('[BLOCK 5] Auslöser & Konflikt');
    expect(text).not.toContain('[BLOCK 6]'); // no object chosen
    expect(text).not.toContain('[BLOCK 7]'); // no virtue chosen
  });

  it('injects a Lore-Schimmer card when deck is empty', async () => {
    vi.mocked(createClient).mockResolvedValue(makeAuthedClient({ ownedCardIds: [] }) as never);
    await POST(makeReq(validBuilderBody));
    const text = lastPersistedDerivedPitch();
    expect(text).toContain('[BLOCK 8] Lore-Schimmer');
    const seed = lastPersistedSeed();
    expect(seed.builder?.injectedCardId).toBeTruthy();
  });

  it('omits Lore-Schimmer when every non-chosen card is owned', async () => {
    const cast = ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'];
    const ownedAll = ALL_CARD_IDS.filter((id) => !cast.includes(id));
    vi.mocked(createClient).mockResolvedValue(
      makeAuthedClient({ ownedCardIds: ownedAll }) as never,
    );
    await POST(makeReq(validBuilderBody));
    const text = lastPersistedDerivedPitch();
    expect(text).not.toContain('[BLOCK 8]');
    const seed = lastPersistedSeed();
    expect(seed.builder?.injectedCardId).toBeUndefined();
  });
});
