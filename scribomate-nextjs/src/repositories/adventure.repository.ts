/**
 * AdventureRepository
 *
 * Handles persistence of adventures + game sessions.
 *
 * Tables:
 *   cnt_adventures          — Adventure skeleton (one row per chosen hook per book)
 *   user_adventure_sessions  — Game state (one row per (user, adventure))
 *
 * State shape (skeleton, session.state) is JSONB in DB; canonical TS
 * types live in `@/shared/types/adventure.types.ts`.
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type {
  AdventureRow,
  AdventureSessionRow,
  AdventureSkeleton,
  AdventureSessionState,
} from '@/shared/types/adventure.types';

// ============================================================================
// Row mappers — JSONB → typed domain object
// ============================================================================

type DbAdventureRow = {
  id: string;
  book_id: string;
  hook_id: string;
  title: unknown;
  pitch: unknown;
  skeleton: unknown;
  build_status: string;
  build_job_id: string | null;
  build_error: string | null;
  created_at: string;
  updated_at: string;
};

function mapAdventureRow(row: DbAdventureRow): AdventureRow {
  return {
    id: row.id,
    book_id: row.book_id,
    hook_id: row.hook_id,
    title: (row.title ?? {}) as AdventureRow['title'],
    pitch: (row.pitch ?? {}) as AdventureRow['pitch'],
    skeleton: (row.skeleton ?? null) as AdventureSkeleton | null,
    build_status: row.build_status as AdventureRow['build_status'],
    build_job_id: row.build_job_id,
    build_error: row.build_error,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

type DbSessionRow = {
  id: string;
  adventure_id: string;
  user_id: string;
  state: unknown;
  status: string;
  restart_count: number;
  started_at: string;
  last_played_at: string;
  completed_at: string | null;
};

function mapSessionRow(row: DbSessionRow): AdventureSessionRow {
  return {
    id: row.id,
    adventure_id: row.adventure_id,
    user_id: row.user_id,
    state: (row.state ?? {}) as AdventureSessionState,
    status: row.status as AdventureSessionRow['status'],
    restart_count: row.restart_count,
    started_at: row.started_at,
    last_played_at: row.last_played_at,
    completed_at: row.completed_at,
  };
}

// ============================================================================
// Adventure CRUD
// ============================================================================

/**
 * Get all adventures (built or pending) for a book. Returned ordered by
 * hook_id ascending (stable for UI).
 */
export async function getAdventuresByBookId(
  bookId: string,
  injected?: RepositoryClient,
): Promise<AdventureRow[]> {
  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('cnt_adventures')
    .select('*')
    .eq('book_id', bookId)
    .order('hook_id', { ascending: true });

  if (error) {
    logger.error('[AdventureRepo] getByBookId failed', { bookId, err: error });
    throw new Error(`Failed to load adventures: ${error.message}`);
  }
  return (data ?? []).map((row) => mapAdventureRow(row as DbAdventureRow));
}

export async function getAdventureById(
  adventureId: string,
  injected?: RepositoryClient,
): Promise<AdventureRow | null> {
  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('cnt_adventures')
    .select('*')
    .eq('id', adventureId)
    .maybeSingle();

  if (error) {
    logger.error('[AdventureRepo] getById failed', { adventureId, err: error });
    throw new Error(`Failed to load adventure: ${error.message}`);
  }
  return data ? mapAdventureRow(data as DbAdventureRow) : null;
}

export interface CreateAdventureInput {
  bookId: string;
  hookId: string;
  title: Record<string, string>;
  pitch: Record<string, string>;
  /** Initial status — typically 'pending', flips to 'building' once pipeline starts. */
  buildStatus?: 'pending' | 'building';
  buildJobId?: string | null;
}

/**
 * Create the adventure row in 'pending' state. Skeleton is null until BUILD finishes.
 * Idempotent: if a row already exists for (book_id, hook_id), returns it unchanged.
 */
export async function createPendingAdventure(
  input: CreateAdventureInput,
  injected?: RepositoryClient,
): Promise<AdventureRow> {
  const client = await resolveClient(injected);

  // Try to fetch existing row first (cheaper than relying on UNIQUE conflict).
  const { data: existing } = await client
    .from('cnt_adventures')
    .select('*')
    .eq('book_id', input.bookId)
    .eq('hook_id', input.hookId)
    .maybeSingle();

  if (existing) {
    return mapAdventureRow(existing as DbAdventureRow);
  }

  const { data, error } = await client
    .from('cnt_adventures')
    .insert({
      book_id: input.bookId,
      hook_id: input.hookId,
      title: input.title,
      pitch: input.pitch,
      build_status: input.buildStatus ?? 'pending',
      build_job_id: input.buildJobId ?? null,
    })
    .select('*')
    .single();

  if (error || !data) {
    logger.error('[AdventureRepo] createPending failed', { input, err: error });
    throw new Error(`Failed to create adventure: ${error?.message ?? 'unknown'}`);
  }
  return mapAdventureRow(data as DbAdventureRow);
}

/**
 * Persist the built skeleton + flip status to 'ready'. Called by
 * AdventureBuildPipelineOrchestrator on success.
 */
export async function setAdventureSkeleton(
  adventureId: string,
  skeleton: AdventureSkeleton,
  injected?: RepositoryClient,
): Promise<AdventureRow> {
  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('cnt_adventures')
    .update({
      skeleton: skeleton as unknown as Json,
      build_status: 'ready',
      build_error: null,
    })
    .eq('id', adventureId)
    .select('*')
    .single();

  if (error || !data) {
    logger.error('[AdventureRepo] setSkeleton failed', { adventureId, err: error });
    throw new Error(`Failed to persist skeleton: ${error?.message ?? 'unknown'}`);
  }
  return mapAdventureRow(data as DbAdventureRow);
}

/**
 * Mark an adventure-build as failed and record the error. Called by
 * AdventureBuildPipelineOrchestrator on terminal failure (after retries exhausted).
 *
 * `errorMessage` can be a plain string or a structured payload — if the
 * caller passes an object it's stringified as JSON so downstream tools
 * (analytics, debug UI) can parse deadlock kinds individually.
 */
export async function setAdventureBuildFailed(
  adventureId: string,
  errorMessage: string | Record<string, unknown>,
  injected?: RepositoryClient,
): Promise<void> {
  const client = await resolveClient(injected);
  const serialised =
    typeof errorMessage === 'string'
      ? errorMessage
      : JSON.stringify(errorMessage);
  const { error } = await client
    .from('cnt_adventures')
    .update({
      build_status: 'failed',
      build_error: serialised,
    })
    .eq('id', adventureId);

  if (error) {
    logger.error('[AdventureRepo] setBuildFailed failed', { adventureId, err: error });
    throw new Error(`Failed to mark build failed: ${error.message}`);
  }
}

/**
 * Update build_status (e.g. flipping pending → building when pipeline starts).
 * Pure status transition, no other fields.
 */
export async function updateAdventureBuildStatus(
  adventureId: string,
  status: 'pending' | 'building' | 'ready' | 'failed',
  buildJobId?: string | null,
  injected?: RepositoryClient,
): Promise<void> {
  const client = await resolveClient(injected);
  const patch: Record<string, unknown> = { build_status: status };
  if (buildJobId !== undefined) patch.build_job_id = buildJobId;

  const { error } = await client
    .from('cnt_adventures')
    .update(patch)
    .eq('id', adventureId);

  if (error) {
    logger.error('[AdventureRepo] updateBuildStatus failed', { adventureId, status, err: error });
    throw new Error(`Failed to update build status: ${error.message}`);
  }
}

// ============================================================================
// Session CRUD
// ============================================================================

export async function getSessionForUser(
  adventureId: string,
  userId: string,
  injected?: RepositoryClient,
): Promise<AdventureSessionRow | null> {
  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('user_adventure_sessions')
    .select('*')
    .eq('adventure_id', adventureId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    logger.error('[AdventureRepo] getSession failed', { adventureId, userId, err: error });
    throw new Error(`Failed to load session: ${error.message}`);
  }
  return data ? mapSessionRow(data as DbSessionRow) : null;
}

export async function getSessionById(
  sessionId: string,
  injected?: RepositoryClient,
): Promise<AdventureSessionRow | null> {
  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('user_adventure_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) {
    logger.error('[AdventureRepo] getSessionById failed', { sessionId, err: error });
    throw new Error(`Failed to load session: ${error.message}`);
  }
  return data ? mapSessionRow(data as DbSessionRow) : null;
}

/**
 * Get-or-create a session for (user, adventure). Returns the existing one
 * if present; otherwise inserts with the given initialState.
 */
export async function getOrCreateSession(
  adventureId: string,
  userId: string,
  initialState: AdventureSessionState,
  injected?: RepositoryClient,
): Promise<AdventureSessionRow> {
  const existing = await getSessionForUser(adventureId, userId, injected);
  if (existing) return existing;

  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('user_adventure_sessions')
    .insert({
      adventure_id: adventureId,
      user_id: userId,
      state: initialState as unknown as Json,
      status: 'active',
    })
    .select('*')
    .single();

  if (error || !data) {
    // Race: a parallel request (React strict-mode double-mount, double-click)
    // inserted between our `getSessionForUser` check above and this INSERT.
    // Postgres returns 23505 on the UNIQUE(adventure_id, user_id) constraint.
    // Recover by re-reading — the winning row is what the caller wants anyway.
    if (error?.code === '23505') {
      const winner = await getSessionForUser(adventureId, userId, injected);
      if (winner) return winner;
    }
    logger.error('[AdventureRepo] createSession failed', { adventureId, userId, err: error });
    throw new Error(`Failed to create session: ${error?.message ?? 'unknown'}`);
  }
  return mapSessionRow(data as DbSessionRow);
}

/**
 * Replace session.state in full. The DB trigger touches last_played_at automatically.
 */
export async function updateSessionState(
  sessionId: string,
  newState: AdventureSessionState,
  injected?: RepositoryClient,
): Promise<AdventureSessionRow> {
  const client = await resolveClient(injected);
  const { data, error } = await client
    .from('user_adventure_sessions')
    .update({ state: newState as unknown as Json })
    .eq('id', sessionId)
    .select('*')
    .single();

  if (error || !data) {
    logger.error('[AdventureRepo] updateState failed', { sessionId, err: error });
    throw new Error(`Failed to update session state: ${error?.message ?? 'unknown'}`);
  }
  return mapSessionRow(data as DbSessionRow);
}

/**
 * Mark session as won (with completed_at) or abandoned.
 */
export async function setSessionStatus(
  sessionId: string,
  status: 'won' | 'abandoned',
  injected?: RepositoryClient,
): Promise<void> {
  const client = await resolveClient(injected);
  const patch: Record<string, unknown> = { status };
  if (status === 'won') {
    patch.completed_at = new Date().toISOString();
  }

  const { error } = await client
    .from('user_adventure_sessions')
    .update(patch)
    .eq('id', sessionId);

  if (error) {
    logger.error('[AdventureRepo] setSessionStatus failed', { sessionId, status, err: error });
    throw new Error(`Failed to update session status: ${error.message}`);
  }
}

/**
 * Soft-reset: wipe state + increment restart_count + flip status back to active.
 * Used by the in-game "Neustart"-Button.
 */
export async function restartSession(
  sessionId: string,
  freshState: AdventureSessionState,
  injected?: RepositoryClient,
): Promise<AdventureSessionRow> {
  const client = await resolveClient(injected);

  // Fetch current restart_count for the increment (Supabase JS has no atomic ++)
  const { data: current, error: readErr } = await client
    .from('user_adventure_sessions')
    .select('restart_count')
    .eq('id', sessionId)
    .single();

  if (readErr || !current) {
    logger.error('[AdventureRepo] restart read failed', { sessionId, err: readErr });
    throw new Error(`Failed to read session for restart: ${readErr?.message ?? 'not found'}`);
  }

  const { data, error } = await client
    .from('user_adventure_sessions')
    .update({
      state: freshState as unknown as Json,
      restart_count: current.restart_count + 1,
      status: 'active',
      completed_at: null,
    })
    .eq('id', sessionId)
    .select('*')
    .single();

  if (error || !data) {
    logger.error('[AdventureRepo] restart write failed', { sessionId, err: error });
    throw new Error(`Failed to restart session: ${error?.message ?? 'unknown'}`);
  }
  return mapSessionRow(data as DbSessionRow);
}
