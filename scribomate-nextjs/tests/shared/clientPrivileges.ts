/**
 * What a browser session may do in the database beyond RLS-guarded table access.
 * Shared by the static migration guard (fast lane, no Docker) and the behavioural
 * test against the local database (tests/security/db-client-privileges.test.ts),
 * so the two cannot drift apart.
 *
 * Fail-closed: anything not listed here is service-role only. Adding an entry is a
 * security decision — the function must check `auth.uid()` against its user
 * argument itself, because SECURITY DEFINER bypasses RLS.
 */

/** Migration that revoked client access to every SECURITY DEFINER function. */
export const LOCKDOWN_MIGRATION = '20261015120000_lock_down_client_privileges.sql';

/**
 * SECURITY DEFINER functions the app calls with a user session
 * (`createClient()`, not the service client). Each one compares `auth.uid()`
 * with its `p_user_id`.
 */
export const CLIENT_CALLABLE_DEFINER_FUNCTIONS = [
  'get_credits_by_book', // api/usage/credits/by-book
  'rpc_mira_grant_starter_pack', // api/mira-cards/pack/grant-starter
  'rpc_mira_open_daily_pack', // api/mira-cards/pack/open
  'rpc_mira_upgrade_card', // api/mira-cards/upgrade-card
] as const;

type WriteCommand = 'INSERT' | 'UPDATE' | 'DELETE';

/**
 * Tables a user session may write directly, and with which commands. Each is
 * the user's own content or own state, scoped to the owner by RLS; anything
 * else — balances, ledgers, usage logs, consent records, game rewards — is
 * written by the server only.
 *
 * Removed 2026-10-15 (round 2): `bill_usage_logs` INSERT/DELETE (a user could
 * delete its own billing evidence), `user_mira_cards` INSERT/UPDATE/DELETE (any
 * card at any level, past the pack RPCs).
 */
export const CLIENT_WRITABLE_TABLES: Record<string, readonly WriteCommand[]> = {
  cnt_adventures: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_book_entities: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_book_sections: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_books: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_collection_items: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_collections: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_entities: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_series: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_series_episodes: ['INSERT', 'UPDATE', 'DELETE'],
  cnt_worlds: ['INSERT', 'UPDATE', 'DELETE'],
  sess_ai_assistant: ['INSERT', 'UPDATE', 'DELETE'],
  sess_whiteboard: ['INSERT', 'UPDATE', 'DELETE'],
  // ExportJobOrchestrator inserts with the user session. Restricted by policy to
  // the user's own books and to non-shared export types — see
  // CLIENT_FORBIDDEN_EXPORT_TYPES.
  sys_jobs_export: ['INSERT'],
  user_adventure_sessions: ['INSERT', 'UPDATE', 'DELETE'],
  user_book_positions: ['INSERT', 'UPDATE', 'DELETE'],
  user_judy_interactions: ['INSERT', 'UPDATE'],
  user_judy_rules_cache: ['INSERT', 'UPDATE'],
  user_preferences: ['INSERT', 'UPDATE', 'DELETE'],
  // Column-limited: CLIENT_WRITABLE_PROFILE_COLUMNS.
  user_profiles: ['UPDATE'],
};

/**
 * Export types every user sees, whoever created the row: /api/audio-assets lists
 * them for all users' music and SFX pickers. A user session must never create
 * one (found 2026-10-15: forged entries with any display name).
 */
export const CLIENT_FORBIDDEN_EXPORT_TYPES = ['audio-asset-sfx', 'audio-asset-music'] as const;

/**
 * Columns of `user_profiles` a user session may write. RLS only decides *which
 * row* (your own) — without column privileges every column of that row was
 * writable, `role` included (found 2026-10-15: self-promotion to admin).
 */
export const CLIENT_WRITABLE_PROFILE_COLUMNS = [
  'last_kid_age', // api/mira-cards/kid-info
  'last_kid_name', // api/mira-cards/kid-info
  'oauth_tokens', // api/auth/oauth/sync-tokens → saveUserTokens
  'oauth_tokens_updated_at', // same
] as const;
