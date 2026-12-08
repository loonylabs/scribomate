/**
 * R91 — Unit tests for `checkWhiteboardSessionCache`.
 *
 * The helper drives the cache-hit short-circuit for the two whiteboard
 * /initiate routes. Test the matrix:
 *   - Session not found / wrong user           → miss
 *   - generated_content[key] missing           → miss
 *   - conversationCount mismatch (stale)       → miss
 *   - conversationCount match                  → hit, returns data + generatedAt
 *   - Both cache keys side-by-side, only one matches → only that one hits
 */

import { describe, it, expect, vi } from 'vitest';
import { checkWhiteboardSessionCache } from '@/lib/services/whiteboard/sessionCache';

type SessionRow = {
  session_data: { conversationHistory?: Array<unknown> } | null;
  generated_content: Record<string, unknown> | null;
};

function mockSupabaseWithSession(row: SessionRow | null) {
  const single = vi.fn().mockResolvedValue({ data: row, error: null });
  const eq2 = vi.fn().mockReturnValue({ single });
  const eq1 = vi.fn().mockReturnValue({ eq: eq2 });
  const select = vi.fn().mockReturnValue({ eq: eq1 });
  const from = vi.fn().mockReturnValue({ select });
  return {
    client: { from } as unknown as Parameters<typeof checkWhiteboardSessionCache>[0],
    spies: { from, select, eq1, eq2, single },
  };
}

describe('checkWhiteboardSessionCache', () => {
  const SESSION_ID = 'sess-1';
  const USER_ID = 'user-1';

  it('returns hit:false when session row is missing', async () => {
    const { client } = mockSupabaseWithSession(null);
    const result = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    expect(result).toEqual({ hit: false });
  });

  it('returns hit:false when generated_content is null', async () => {
    const { client } = mockSupabaseWithSession({
      session_data: { conversationHistory: [{}, {}] },
      generated_content: null,
    });
    const result = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    expect(result).toEqual({ hit: false });
  });

  it('returns hit:false when the cache key is absent', async () => {
    const { client } = mockSupabaseWithSession({
      session_data: { conversationHistory: [{}, {}] },
      generated_content: { storyPreview: { data: 'X', generatedAt: 'T', conversationCount: 2 } },
    });
    const result = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    expect(result).toEqual({ hit: false });
  });

  it('returns hit:false when conversationCount is stale', async () => {
    const { client } = mockSupabaseWithSession({
      session_data: { conversationHistory: [{}, {}, {}, {}] }, // 4 messages now
      generated_content: {
        blurb: { data: { headline: 'old' }, generatedAt: '2026-01-01T00:00:00Z', conversationCount: 2 },
      },
    });
    const result = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    expect(result).toEqual({ hit: false });
  });

  it('returns hit:true with data + generatedAt when conversationCount matches', async () => {
    const cachedData = { headline: 'fresh' };
    const { client } = mockSupabaseWithSession({
      session_data: { conversationHistory: [{}, {}, {}] }, // 3 messages
      generated_content: {
        blurb: { data: cachedData, generatedAt: '2026-04-30T12:00:00Z', conversationCount: 3 },
      },
    });
    const result = await checkWhiteboardSessionCache<typeof cachedData>(
      client,
      SESSION_ID,
      USER_ID,
      'blurb',
    );
    expect(result).toEqual({
      hit: true,
      data: cachedData,
      generatedAt: '2026-04-30T12:00:00Z',
    });
  });

  it('treats empty conversationHistory as length 0 and matches conversationCount=0', async () => {
    const { client } = mockSupabaseWithSession({
      session_data: { conversationHistory: [] },
      generated_content: {
        storyPreview: { data: 'P', generatedAt: 'T', conversationCount: 0 },
      },
    });
    const result = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'storyPreview');
    expect(result).toEqual({ hit: true, data: 'P', generatedAt: 'T' });
  });

  it('handles missing session_data (treats history-length as 0)', async () => {
    const { client } = mockSupabaseWithSession({
      session_data: null,
      generated_content: {
        blurb: { data: 'B', generatedAt: 'T', conversationCount: 0 },
      },
    });
    const result = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    expect(result).toEqual({ hit: true, data: 'B', generatedAt: 'T' });
  });

  it('isolates cache keys: blurb hit does not bleed into storyPreview lookup', async () => {
    const { client } = mockSupabaseWithSession({
      session_data: { conversationHistory: [{}, {}] },
      generated_content: {
        blurb: { data: 'B', generatedAt: 'T1', conversationCount: 2 },
        // No storyPreview entry.
      },
    });
    const blurb = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    const preview = await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'storyPreview');
    expect(blurb).toEqual({ hit: true, data: 'B', generatedAt: 'T1' });
    expect(preview).toEqual({ hit: false });
  });

  it('queries sess_whiteboard filtered by both session_id and user_id (RLS-safe)', async () => {
    const { client, spies } = mockSupabaseWithSession({
      session_data: { conversationHistory: [{}] },
      generated_content: { blurb: { data: 'X', generatedAt: 'T', conversationCount: 1 } },
    });
    await checkWhiteboardSessionCache(client, SESSION_ID, USER_ID, 'blurb');
    expect(spies.from).toHaveBeenCalledWith('sess_whiteboard');
    expect(spies.eq1).toHaveBeenCalledWith('session_id', SESSION_ID);
    expect(spies.eq2).toHaveBeenCalledWith('user_id', USER_ID);
  });
});
