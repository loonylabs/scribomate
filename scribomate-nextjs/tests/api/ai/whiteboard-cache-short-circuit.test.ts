/**
 * R91 — End-to-end smoke for the cache-hit short-circuit on the two
 * whiteboard /initiate routes.
 *
 * Wires up: route handler → orchestrator → preValidate hook →
 * `checkWhiteboardSessionCache` → `buildCachedShortCircuit` → JSON response.
 * No LLM call, no reservation RPC, no Realtime — just the fast synchronous
 * branch.
 *
 * Asserts the discriminator (`cached: true`), zero-cost quotaInfo, and that
 * the cached payload is returned verbatim under `data`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetUser } = vi.hoisted(() => ({ mockGetUser: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

interface SessionCacheData {
  blurb?: { data: unknown; generatedAt: string; conversationCount: number };
  storyPreview?: { data: unknown; generatedAt: string; conversationCount: number };
}

function mockServiceClientWithSession(generated_content: SessionCacheData, conversationCount: number) {
  const sessionRow = {
    session_data: {
      conversationHistory: Array.from({ length: conversationCount }, () => ({
        role: 'user' as const,
        content: 'x',
        timestamp: 'T',
      })),
    },
    generated_content,
  };
  const single = vi.fn().mockResolvedValue({ data: sessionRow, error: null });
  const eq2 = vi.fn().mockReturnValue({ single });
  const eq1 = vi.fn().mockReturnValue({ eq: eq2 });
  const select = vi.fn().mockReturnValue({ eq: eq1 });
  const from = vi.fn(() => ({ select }));
  return {
    from,
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
}

const { mockServiceClient } = vi.hoisted(() => ({ mockServiceClient: vi.fn() }));
vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: () => mockServiceClient(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUser.mockResolvedValue({
    data: { user: { id: '11111111-1111-4111-8111-111111111111', email: 't@t.test' } },
    error: null,
  });
});

function buildRequest(path: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('whiteboard /initiate — cache-hit short-circuit (R91)', () => {
  it('generate-blurb returns cached:true without creating a job when conversationCount matches', async () => {
    const cachedBlurb = { headline: 'Cached headline', body: 'Cached body' };
    mockServiceClient.mockReturnValue(
      mockServiceClientWithSession(
        {
          blurb: { data: cachedBlurb, generatedAt: '2026-04-30T10:00:00Z', conversationCount: 4 },
        },
        4,
      ),
    );

    const { POST } = await import('@/app/api/whiteboard/generate-blurb/initiate/route');
    const res = await POST(
      buildRequest('/api/whiteboard/generate-blurb/initiate', {
        sessionId: 'sess-1',
        model: 'gemini-3-flash-preview',
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      success: true,
      cached: true,
      data: { blurb: cachedBlurb },
      estimatedCredits: 0,
      quotaInfo: { creditsUsed: 0, costDollars: 0 },
    });
    expect(json.jobId).toBeUndefined();
    // No reservation RPC call — preValidate short-circuited before it.
    const client = mockServiceClient.mock.results[0]?.value as { rpc: ReturnType<typeof vi.fn> };
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it('generate-story-preview returns cached:true with bookNameUpdated:false on cache hit', async () => {
    const cachedPreview = {
      suggestedTitle: 'Cached title',
      synopsis: 'Cached synopsis',
    };
    mockServiceClient.mockReturnValue(
      mockServiceClientWithSession(
        {
          storyPreview: {
            data: cachedPreview,
            generatedAt: '2026-04-30T10:00:00Z',
            conversationCount: 3,
          },
        },
        3,
      ),
    );

    const { POST } = await import('@/app/api/whiteboard/generate-story-preview/initiate/route');
    const res = await POST(
      buildRequest('/api/whiteboard/generate-story-preview/initiate', {
        sessionId: 'sess-1',
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      success: true,
      cached: true,
      data: {
        preview: cachedPreview,
        bookNameUpdated: false,
      },
      estimatedCredits: 0,
      quotaInfo: { creditsUsed: 0, costDollars: 0 },
    });
    expect(json.jobId).toBeUndefined();
  });

  it('does NOT short-circuit when conversationCount is stale', async () => {
    mockServiceClient.mockReturnValue(
      mockServiceClientWithSession(
        {
          blurb: { data: { headline: 'old' }, generatedAt: 'T', conversationCount: 2 },
        },
        5, // session has grown to 5 messages
      ),
    );

    const { POST } = await import('@/app/api/whiteboard/generate-blurb/initiate/route');
    const res = await POST(
      buildRequest('/api/whiteboard/generate-blurb/initiate', {
        sessionId: 'sess-1',
        model: 'gemini-3-flash-preview',
      }),
    );

    // Should continue past preValidate into the orchestrator's
    // reservation path. The reservation will fail with our null-RPC mock,
    // surfacing as a 5xx — but critically NOT a 200 cached response.
    const json = await res.json();
    expect(json.cached).toBeUndefined();
  });
});
