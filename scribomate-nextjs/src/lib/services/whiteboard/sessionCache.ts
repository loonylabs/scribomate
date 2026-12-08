/**
 * Whiteboard session-cache check for /initiate routes (R91).
 *
 * Two whiteboard /initiate routes (`generate-blurb`, `generate-story-preview`)
 * persist their LLM result into `sess_whiteboard.generated_content` keyed by
 * the conversation length at generation time. When the user re-clicks
 * "Generate" without extending the conversation, the legacy non-/initiate
 * routes returned the cached result without an LLM call. This helper
 * restores that pattern in the post-R42 world: route `preValidate` calls
 * this helper, and on a hit returns a `short-circuit` outcome via
 * `buildCachedShortCircuit`.
 *
 * Single source of truth for the cache-key shape — both routes share it,
 * future whiteboard /initiate routes that cache by conversationCount can
 * adopt the same pattern.
 */

import type { SupabaseServiceClient } from '@/lib/services/jobs/types';

/**
 * Keys under `sess_whiteboard.generated_content` that follow the
 * `{ data, generatedAt, conversationCount }` cache shape.
 */
export type WhiteboardCacheKey = 'blurb' | 'storyPreview';

interface SessionCacheRow {
  session_data: {
    conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }>;
  } | null;
  generated_content: Record<string, unknown> | null;
}

interface CacheEntry<T> {
  data: T;
  generatedAt: string;
  conversationCount: number;
}

export type WhiteboardCacheCheck<T> =
  | { hit: true; data: T; generatedAt: string }
  | { hit: false };

/**
 * Look up `sess_whiteboard.generated_content[cacheKey]` for the given
 * session and return a hit only if its stored `conversationCount` matches
 * the session's current `conversationHistory.length`.
 *
 * Caller must own the session — the query filters by `session_id` AND
 * `user_id`. Returns `{ hit: false }` for missing session, missing cache
 * entry, or stale conversationCount.
 */
export async function checkWhiteboardSessionCache<T>(
  supabase: SupabaseServiceClient,
  sessionId: string,
  userId: string,
  cacheKey: WhiteboardCacheKey,
): Promise<WhiteboardCacheCheck<T>> {
  const { data: session } = await (supabase
    .from('sess_whiteboard')
    .select('session_data, generated_content')
    .eq('session_id', sessionId)
    .eq('user_id', userId)
    .single() as unknown as Promise<{ data: SessionCacheRow | null; error: unknown }>);

  if (!session) return { hit: false };

  const currentCount = session.session_data?.conversationHistory?.length ?? 0;
  const entry = session.generated_content?.[cacheKey] as CacheEntry<T> | undefined;
  if (!entry) return { hit: false };
  if (entry.conversationCount !== currentCount) return { hit: false };

  return { hit: true, data: entry.data, generatedAt: entry.generatedAt };
}
