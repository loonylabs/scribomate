// @vitest-environment jsdom
/**
 * R91 — Unit tests for `postViaJobPipeline` cached-branch handling.
 *
 * The Realtime path is exercised via E2E + integration tests; here we only
 * lock down the synchronous cache-hit branch (early-return without ever
 * subscribing to a Supabase channel). If a cache-hit response ever
 * accidentally lands in the Realtime branch, a real user-side bug emerges:
 * the helper would await Realtime forever for a job that doesn't exist.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Supabase client must be mocked because postViaJobPipeline calls
// `createClient()` even on the cache-hit path (top of the function).
// We assert below that `.channel()` is never invoked.
const channelSpy = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ channel: channelSpy }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { postViaJobPipeline } from '@/lib/services/runLLMJob';

const ORIGINAL_FETCH = global.fetch;

describe('postViaJobPipeline — cached-branch (R91)', () => {
  beforeEach(() => {
    channelSpy.mockReset();
  });

  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('resolves immediately with isCached:true when /initiate returns cached:true', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        cached: true,
        data: { blurb: { headline: 'cached' } },
        estimatedCredits: 0,
        quotaInfo: { creditsUsed: 0, costDollars: 0 },
      }),
    }) as unknown as typeof fetch;

    const result = await postViaJobPipeline<{ blurb: { headline: string } }>(
      '/api/whiteboard/generate-blurb/initiate',
      { sessionId: 's1' },
    );

    expect(result).toEqual({
      data: { blurb: { headline: 'cached' } },
      quotaInfo: { creditsUsed: 0, costDollars: 0 },
      isCached: true,
    });
  });

  it('does NOT open a Realtime channel for cached responses', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        cached: true,
        data: {},
        estimatedCredits: 0,
        quotaInfo: { creditsUsed: 0, costDollars: 0 },
      }),
    }) as unknown as typeof fetch;

    await postViaJobPipeline('/api/whiteboard/generate-blurb/initiate', {});
    expect(channelSpy).not.toHaveBeenCalled();
  });

  it('defaults missing quotaInfo to zeros (defensive against older route shapes)', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        cached: true,
        data: { x: 1 },
        // quotaInfo intentionally missing
      }),
    }) as unknown as typeof fetch;

    const result = await postViaJobPipeline('/api/whiteboard/generate-blurb/initiate', {});
    expect(result.quotaInfo).toEqual({ creditsUsed: 0, costDollars: 0 });
    expect(result.isCached).toBe(true);
  });

  it('throws when /initiate returns non-ok HTTP', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'boom',
    }) as unknown as typeof fetch;

    await expect(
      postViaJobPipeline('/api/whiteboard/generate-blurb/initiate', {}),
    ).rejects.toThrow(/Initiate 500/);
    expect(channelSpy).not.toHaveBeenCalled();
  });
});
