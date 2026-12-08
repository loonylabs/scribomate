/**
 * Character-Entity upsert — Single entry point for creating or updating
 * character entities across all book creation flows (Whiteboard-Concept,
 * Book-Creator-Wizard, Story-Spark-Enrich, Illustration-Extract).
 *
 * Behaviour:
 *   1. Find existing character entity by (userId, worldId, normalized-name).
 *   2. If found: shallow-merge new `data` onto existing (new fields override,
 *      missing keys preserved). Return existing entity.
 *   3. If not found: create new row in `cnt_entities` with
 *      `entity_type='character'`.
 *   4. If `bookId` provided: ensure `cnt_book_entities` pivot exists
 *      (idempotent — skip if already linked).
 *
 * @since character-data consolidation (entity-backed characters)
 */

import { EntityRepository } from '@/repositories/entity.repository';
import { BookEntityRepository } from '@/repositories/book-entity.repository';
import { logger } from '@/lib/logging';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';
import type { Entity } from '@/types/ScribomateBookData';
import type { CharacterEntityData } from '@/lib/api/schemas/entity.schemas';

export interface UpsertCharacterEntityInput {
  supabase: RepositoryClient;
  userId: string;
  worldId: string;
  /** When provided, a pivot row in cnt_book_entities is ensured. */
  bookId?: string;
  name: string;
  description?: string;
  data: Partial<CharacterEntityData>;
  /** Optional pivot role (e.g. 'protagonist'). */
  role?: string;
  /** Optional pivot display order (default 0). */
  displayOrder?: number;
}

export interface UpsertCharacterEntityResult {
  entity: Entity;
  /** True when a new entity row was created, false when an existing one was updated. */
  created: boolean;
  /** True when a pivot was created, false when it already existed or bookId was omitted. */
  pivotCreated: boolean;
}

function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Upserts a character entity and (optionally) its book-pivot. Used by every
 * write path that produces characters: whiteboard-concept-finalize,
 * illustration-extract, story-spark-enrich, book-creator-wizard, and the
 * lazy-legacy-migrator in `characterDetailsLoader.ts`.
 */
export async function upsertCharacterEntity(
  input: UpsertCharacterEntityInput,
): Promise<UpsertCharacterEntityResult> {
  const {
    supabase,
    userId,
    worldId,
    bookId,
    name,
    description,
    data,
    role,
    displayOrder,
  } = input;

  const entityRepo = new EntityRepository(supabase);
  const pivotRepo = new BookEntityRepository(supabase);

  const existing = await entityRepo.loadByType(worldId, userId, 'character');
  const normalized = normalizeName(name);
  const match = existing.find((e) => normalizeName(e.name) === normalized);

  let entity: Entity;
  let created = false;

  if (match) {
    const merged = { ...(match.data ?? {}), ...data };
    entity = await entityRepo.update(match.id, userId, {
      data: merged,
      description: description ?? match.description,
    });
    logger.debug('Character entity updated', {
      context: 'upsertCharacterEntity',
      metadata: { entityId: entity.id, worldId, name, mergedKeys: Object.keys(data) },
    });
  } else {
    entity = await entityRepo.create({
      userId,
      worldId,
      entityType: 'character',
      name,
      description,
      data: data as Record<string, unknown>,
    });
    created = true;
    logger.info('Character entity created', {
      context: 'upsertCharacterEntity',
      metadata: { entityId: entity.id, worldId, name },
    });
  }

  let pivotCreated = false;
  if (bookId) {
    const linked = await pivotRepo.isLinked(bookId, entity.id);
    if (!linked) {
      await pivotRepo.create({
        bookId,
        entityId: entity.id,
        role,
        displayOrder: displayOrder ?? 0,
      });
      pivotCreated = true;
      logger.debug('Book-entity pivot created', {
        context: 'upsertCharacterEntity',
        metadata: { bookId, entityId: entity.id, role },
      });
    }
  }

  return { entity, created, pivotCreated };
}
