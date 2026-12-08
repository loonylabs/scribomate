/**
 * Whiteboard Rename-Entity Service
 *
 * Domain logic for renaming a whiteboard-story entity (book title, main /
 * supporting character, setting) across the book's concept and all
 * generated sections atomically.
 *
 * Extracted from the `rename-entity/initiate` route in the R42-Closure-
 * Sweep (Phase 7). The route file now only owns the LLM-Job factory
 * config + the two thin closures that delegate to this service —
 * everything below is pure domain code.
 *
 * Behavior is identical to the previous in-route implementation. See the
 * route file's header for the rename strategy at a glance.
 */

import { logger } from '@/lib/logging';
import { ensureCharactersFromConcept } from '@/lib/services/entities/ensureCharactersFromConcept';
import { ensureBookHasWorld } from '@/lib/services/entities/ensureBookHasWorld';
import { EntityRepository } from '@/repositories/entity.repository';
import { normalizeName } from '@/lib/voice/characterDetailsLoader';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';
import type { renameEntityRequestSchema } from '@/lib/api/schemas/whiteboard.schemas';
import type { RenameEntityType } from '@/usecases/ai-usecases/whiteboard/rename-entity.usecase';
import type { createJobServiceClient } from '@/lib/services/jobs/serviceClient';

const LOG_CTX = 'whiteboard/rename-entity';

type ServiceClient = ReturnType<typeof createJobServiceClient>;
export type RenameEntityInput = z.infer<typeof renameEntityRequestSchema>;

interface RenameSectionRow {
  id: string;
  name: string;
  description: string | null;
  selected_draft: Record<string, unknown> | null;
  section_order?: number;
}

interface BookRow {
  id: string;
  user_id: string;
  title: string | null;
  book_data: Record<string, unknown> | null;
  world_id: string | null;
}

// Flat key encoding helpers (must stay stable — the LLM echoes them back)
export const RENAME_KEYS = {
  bookTitle: 'concept.title',
  premise: 'concept.plot.premise',
  mainDesc: 'concept.mainCharacter.description',
  mainAppear: 'concept.mainCharacter.appearance',
  settingDesc: 'concept.setting.description',
  supportingRole: (i: number) => `concept.supportingCharacters.${i}.role`,
  supportingAppear: (i: number) => `concept.supportingCharacters.${i}.appearance`,
  sectionTitle: (i: number) => `concept.sections.${i}.title`,
  sectionOutline: (i: number) => `concept.sections.${i}.outline`,
  sectionDesc: (id: string) => `section.${id}.description`,
  sectionContent: (id: string) => `section.${id}.content`,
} as const;

/** Snapshot of the book + sections — loaded once per LLM call and once
 *  per persistence step (atomic re-read at write-time). */
export interface BookSnapshot {
  book: BookRow;
  sections: RenameSectionRow[];
  concept: WhiteboardStoryConcept | undefined;
  bookData: Record<string, unknown>;
  wsConfig: { concept?: WhiteboardStoryConcept; title?: string } | undefined;
}

export async function loadBookSnapshot(
  serviceClient: ServiceClient,
  bookId: string,
  userId: string,
): Promise<BookSnapshot> {
  const { data: book, error: bookErr } = await serviceClient
    .from('cnt_books')
    .select('id, user_id, title, book_data, world_id')
    .eq('id', bookId)
    .single();

  if (bookErr || !book) {
    throw new Error('Book not found');
  }
  if ((book as BookRow).user_id !== userId) {
    throw new Error('Forbidden');
  }

  const { data: sectionsData, error: secErr } = await serviceClient
    .from('cnt_book_sections')
    .select('id, name, description, selected_draft, section_order')
    .eq('book_id', bookId)
    .order('section_order', { ascending: true });

  if (secErr) {
    throw new Error(`Failed to load sections: ${secErr.message}`);
  }

  const bookRow = book as BookRow;
  const bookData = (bookRow.book_data as Record<string, unknown>) || {};
  const wsConfig = (bookData.book as { whiteboardStoryConfig?: { concept?: WhiteboardStoryConcept; title?: string } } | undefined)
    ?.whiteboardStoryConfig;

  return {
    book: bookRow,
    sections: (sectionsData || []) as RenameSectionRow[],
    concept: wsConfig?.concept,
    bookData,
    wsConfig,
  };
}

/**
 * Validate that the `oldName` in the input actually matches the current
 * value in the concept / book. Throws if mismatched — this prevents
 * stale-state renames where the entity was already renamed but the
 * client cached the old name.
 */
export function validateOldName(
  input: RenameEntityInput,
  concept: WhiteboardStoryConcept | undefined,
  bookTitle: string | null,
): void {
  const { entityType, oldName, targetIndex } = input;
  if (entityType === 'supportingCharacter') {
    if (typeof targetIndex !== 'number') {
      throw new Error('targetIndex is required for supportingCharacter');
    }
    const sc = concept?.supportingCharacters?.[targetIndex];
    if (sc && sc.name !== oldName) {
      throw new Error(`oldName mismatch — expected "${sc.name}"`);
    }
  } else if (entityType === 'mainCharacter') {
    if (concept?.mainCharacter && concept.mainCharacter.name !== oldName) {
      throw new Error('oldName mismatch for mainCharacter');
    }
  } else if (entityType === 'setting') {
    if (concept?.setting && concept.setting.name !== oldName) {
      throw new Error('oldName mismatch for setting');
    }
  } else if (entityType === 'bookTitle') {
    if (concept?.title !== oldName && bookTitle !== oldName) {
      throw new Error('oldName mismatch for bookTitle');
    }
  }
}

/**
 * Collect every prose field that needs LLM rewriting into a flat
 * key→value map. The LLM echoes the same keys back so we know which
 * field to update. Empty strings are dropped before returning.
 */
export function collectProseFields(
  concept: WhiteboardStoryConcept | undefined,
  sections: RenameSectionRow[],
  entityType: RenameEntityType,
): Record<string, string> {
  const fields: Record<string, string> = {};
  if (entityType !== 'bookTitle' && concept?.title) {
    fields[RENAME_KEYS.bookTitle] = concept.title;
  }
  if (concept?.plot?.premise) fields[RENAME_KEYS.premise] = concept.plot.premise;
  if (concept?.mainCharacter?.description) fields[RENAME_KEYS.mainDesc] = concept.mainCharacter.description;
  if (concept?.mainCharacter?.appearance) fields[RENAME_KEYS.mainAppear] = concept.mainCharacter.appearance;
  if (concept?.setting?.description) fields[RENAME_KEYS.settingDesc] = concept.setting.description;
  concept?.supportingCharacters?.forEach((sc, i) => {
    if (sc.role) fields[RENAME_KEYS.supportingRole(i)] = sc.role;
    if (sc.appearance) fields[RENAME_KEYS.supportingAppear(i)] = sc.appearance;
  });
  concept?.sections?.forEach((s, i) => {
    if (s.title) fields[RENAME_KEYS.sectionTitle(i)] = s.title;
    if (s.outline) fields[RENAME_KEYS.sectionOutline(i)] = s.outline;
  });
  for (const sec of sections) {
    if (sec.description) fields[RENAME_KEYS.sectionDesc(sec.id)] = sec.description;
    const draftContent = (sec.selected_draft as { content?: unknown })?.content;
    if (typeof draftContent === 'string' && draftContent.length > 0) {
      fields[RENAME_KEYS.sectionContent(sec.id)] = draftContent;
    }
  }
  for (const key of Object.keys(fields)) {
    if (!fields[key]?.trim()) delete fields[key];
  }
  return fields;
}

/**
 * Apply the LLM rewrites + the deterministic name-swap to a deep-copied
 * concept. Character renames are NEVER written into the concept — the
 * R37 entity sync below is the source of truth for those.
 */
function applyConceptRewrites(
  snapshot: BookSnapshot,
  input: RenameEntityInput,
  rewritten: Record<string, string>,
): Partial<WhiteboardStoryConcept> | undefined {
  const { concept } = snapshot;
  if (!concept) return undefined;
  const updated: Partial<WhiteboardStoryConcept> = JSON.parse(JSON.stringify(concept));

  if (input.entityType === 'bookTitle') {
    updated.title = input.newName;
  } else if (input.entityType === 'setting' && updated.setting) {
    updated.setting.name = input.newName;
  }

  if (rewritten[RENAME_KEYS.bookTitle] !== undefined) updated.title = rewritten[RENAME_KEYS.bookTitle];
  if (rewritten[RENAME_KEYS.premise] !== undefined && updated.plot) {
    updated.plot.premise = rewritten[RENAME_KEYS.premise];
  }
  if (rewritten[RENAME_KEYS.settingDesc] !== undefined && updated.setting) {
    updated.setting.description = rewritten[RENAME_KEYS.settingDesc];
  }
  updated.sections?.forEach((s, i) => {
    const title = rewritten[RENAME_KEYS.sectionTitle(i)];
    const outline = rewritten[RENAME_KEYS.sectionOutline(i)];
    if (title !== undefined) s.title = title;
    if (outline !== undefined) s.outline = outline;
  });

  return updated;
}

/**
 * Build the per-section update payload that gets passed to the
 * `rename_whiteboard_entity` RPC.
 */
function buildSectionUpdates(
  snapshot: BookSnapshot,
  updatedConcept: Partial<WhiteboardStoryConcept> | undefined,
  rewritten: Record<string, string>,
): Array<{
  id: string;
  name: string;
  description: string | null;
  selected_draft: Record<string, unknown> | null;
}> {
  return snapshot.sections.map((sec, i) => {
    const conceptSectionTitle = updatedConcept?.sections?.[i]?.title;
    const newSectionName = conceptSectionTitle ?? sec.name;
    const newDescription = rewritten[RENAME_KEYS.sectionDesc(sec.id)] ?? sec.description;
    const draftContent = rewritten[RENAME_KEYS.sectionContent(sec.id)];
    let newSelectedDraft: Record<string, unknown> | null = sec.selected_draft;
    if (draftContent !== undefined && sec.selected_draft) {
      newSelectedDraft = { ...sec.selected_draft, content: draftContent };
    }
    return {
      id: sec.id,
      name: newSectionName,
      description: newDescription,
      selected_draft: newSelectedDraft,
    };
  });
}

/**
 * R37 entity sync — keep `cnt_entities` in step with the renamed
 * concept character. Non-fatal: the concept RPC has already succeeded;
 * a sync failure is logged but does not bubble.
 */
async function syncEntitiesAfterCharacterRename(
  serviceClient: ServiceClient,
  input: RenameEntityInput,
  userId: string,
  snapshot: BookSnapshot,
): Promise<void> {
  if (input.entityType !== 'mainCharacter' && input.entityType !== 'supportingCharacter') return;

  try {
    const { worldId } = await ensureBookHasWorld({
      supabase: serviceClient,
      userId,
      bookId: input.bookId,
      bookTitle: snapshot.concept?.title ?? snapshot.book.title ?? undefined,
    });

    if (snapshot.concept) {
      await ensureCharactersFromConcept({
        supabase: serviceClient,
        userId,
        bookId: input.bookId,
        worldId,
        concept: snapshot.concept,
      });
    }

    const entityRepo = new EntityRepository(serviceClient);
    const characterEntities = await entityRepo.loadByType(worldId, userId, 'character');
    const target = characterEntities.find(
      (e) => normalizeName(e.name) === normalizeName(input.oldName),
    );
    if (target && target.name !== input.newName) {
      await entityRepo.update(target.id, userId, { name: input.newName });
      logger.info('[rename-entity] Entity name updated', {
        context: LOG_CTX,
        metadata: { bookId: input.bookId, entityId: target.id, oldName: input.oldName, newName: input.newName },
      });
    } else if (!target) {
      logger.warn('[rename-entity] No matching entity found for rename', {
        context: LOG_CTX,
        metadata: { bookId: input.bookId, oldName: input.oldName, worldId },
      });
    }
  } catch (error) {
    logger.error('[rename-entity] R37 entity sync failed (non-fatal)', {
      context: LOG_CTX,
      error: error instanceof Error ? error.message : String(error),
      metadata: { bookId: input.bookId, entityType: input.entityType, oldName: input.oldName, newName: input.newName },
    });
  }
}

export interface RenameApplyResult {
  updatedConcept?: Partial<WhiteboardStoryConcept>;
  bookTitle: string | null;
  sectionsUpdated: number;
}

/**
 * Apply the LLM rewrites to the concept + sections, persist via the
 * `rename_whiteboard_entity` RPC (one transaction → rollback on partial
 * failure), and run the R37 entity sync for character renames.
 *
 * `serviceClient` and `snapshot` are passed in so the route can re-read
 * the snapshot at write-time (atomic vs the LLM-call-time snapshot).
 */
export async function applyRename(
  serviceClient: ServiceClient,
  input: RenameEntityInput,
  userId: string,
  snapshot: BookSnapshot,
  rewritten: Record<string, string>,
): Promise<RenameApplyResult> {
  const updatedConcept = applyConceptRewrites(snapshot, input, rewritten);

  const updatedBookData = updatedConcept
    ? {
        ...snapshot.bookData,
        book: {
          ...((snapshot.bookData.book as Record<string, unknown>) || {}),
          whiteboardStoryConfig: {
            ...(snapshot.wsConfig || {}),
            concept: updatedConcept,
            ...(input.entityType === 'bookTitle' ? { title: input.newName } : {}),
          },
        },
      }
    : snapshot.bookData;

  const newBookTitle =
    input.entityType === 'bookTitle'
      ? input.newName
      : (updatedConcept && snapshot.concept && updatedConcept.title !== snapshot.concept.title)
        ? updatedConcept.title ?? snapshot.book.title
        : snapshot.book.title;

  const sectionUpdates = buildSectionUpdates(snapshot, updatedConcept, rewritten);

  const { error: rpcError } = await serviceClient.rpc('rename_whiteboard_entity', {
    p_book_id: input.bookId,
    p_user_id: userId,
    p_new_title: newBookTitle ?? '',
    p_new_book_data: updatedBookData as unknown as Json,
    p_section_updates: sectionUpdates as unknown as Json,
  });

  if (rpcError) {
    logger.error('[rename-entity] RPC failed', {
      context: LOG_CTX,
      error: rpcError.message,
      metadata: { bookId: input.bookId, entityType: input.entityType },
    });
    throw new Error(`Failed to persist rename: ${rpcError.message}`);
  }

  await syncEntitiesAfterCharacterRename(serviceClient, input, userId, snapshot);

  return {
    updatedConcept,
    bookTitle: newBookTitle,
    sectionsUpdated: sectionUpdates.length,
  };
}
