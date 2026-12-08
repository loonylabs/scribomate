/**
 * Ensure a book has an associated cnt_worlds row (server-side).
 *
 * Mirror of the client-side `useEnsureBookWorld` hook for flows that run
 * outside the React lifecycle — agent pipelines (whiteboardStoryPhase) and
 * API routes (rename-entity, future admin migrations). Every character
 * entity in `cnt_entities` needs a `world_id` (NOT NULL FK), so any flow
 * that produces characters must guarantee the book has a world first.
 *
 * Behaviour:
 *   - If `cnt_books.world_id` is set → return it unchanged.
 *   - Otherwise → create a new world named `"<book title>'s World"`,
 *     update `cnt_books.world_id`, return the new id.
 *
 * @since character-data consolidation (entity-backed characters), follow-up fix
 */

import { createWorldRepository } from '@/repositories/world.repository';
import { logger } from '@/lib/logging';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

export interface EnsureBookHasWorldInput {
  supabase: RepositoryClient;
  userId: string;
  bookId: string;
  /** Optional — used for the default world name. Falls back to "Untitled". */
  bookTitle?: string | null;
}

export interface EnsureBookHasWorldResult {
  worldId: string;
  created: boolean;
}

export async function ensureBookHasWorld(
  input: EnsureBookHasWorldInput,
): Promise<EnsureBookHasWorldResult> {
  const { supabase, userId, bookId, bookTitle } = input;

  const { data: book, error: fetchErr } = await supabase
    .from('cnt_books')
    .select('id, user_id, world_id, title')
    .eq('id', bookId)
    .single();

  if (fetchErr || !book) {
    throw new Error(`ensureBookHasWorld: book ${bookId} not found — ${fetchErr?.message ?? 'no row'}`);
  }
  if (book.user_id !== userId) {
    throw new Error(`ensureBookHasWorld: book ${bookId} does not belong to user ${userId}`);
  }

  if (book.world_id) {
    return { worldId: book.world_id as string, created: false };
  }

  // Create a new world — matches the client-side naming convention
  const worldName = `${bookTitle ?? book.title ?? 'Untitled'}'s World`;
  const worldRepo = createWorldRepository(supabase);
  const world = await worldRepo.create(userId, worldName);

  const { error: updateErr } = await supabase
    .from('cnt_books')
    .update({ world_id: world.id })
    .eq('id', bookId);

  if (updateErr) {
    throw new Error(`ensureBookHasWorld: failed to link world ${world.id} to book ${bookId} — ${updateErr.message}`);
  }

  logger.info('Auto-created world for book', {
    context: 'ensureBookHasWorld',
    metadata: { bookId, worldId: world.id, worldName },
  });

  return { worldId: world.id, created: true };
}
