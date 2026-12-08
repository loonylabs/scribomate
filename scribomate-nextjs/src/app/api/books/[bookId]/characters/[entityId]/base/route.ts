/**
 * PATCH /api/books/[bookId]/characters/[entityId]/base
 *
 * Updates the WORLD-GLOBAL character entity — writes into
 * `cnt_entities.data`. Affects every book that uses this entity.
 *
 * This is the canonical write path for character metadata after R39
 * (replaces `character[].details` updates going through
 * `PATCH /api/books/[bookId]/illustration`).
 *
 * Body: `characterBasePatchSchema` (partial of `characterEntityDataSchema`).
 * Empty string / empty array fields are treated as "remove key" before the
 * repo shallow-merges — the entity's `data` JSONB stays tidy.
 *
 * Response: fresh `CharacterDetail` (merged Base + Book-Override view,
 * identical to what `loadBookCharacterDetails` returns for that book).
 *
 * @since R39 phase A
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthWithClient, validateBody, handleAPIError } from '@/lib/api';
import { EntityRepository } from '@/repositories/entity.repository';
import { BookEntityRepository } from '@/repositories/book-entity.repository';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { logger } from '@/lib/logging';

/**
 * Permissive base-patch schema: same rationale as the book-override route —
 * the client sends `{ age: null }` to clear a single field, so every
 * character-data key accepts `T | null`. The stripEmpty helper below turns
 * null / empty string / empty array into "drop this key" during the merge,
 * keeping `cnt_entities.data` tidy.
 */
const characterBaseClearPatchSchema = z.object({
  gender: z.union([z.enum(['male', 'female', 'nonbinary', 'unknown']), z.null()]).optional(),
  species: z.union([z.string(), z.null()]).optional(),
  traits: z.union([z.array(z.string()), z.null()]).optional(),
  appearance: z.union([z.string(), z.null()]).optional(),
  distinctiveFeatures: z.union([z.string(), z.null()]).optional(),
  age: z.union([z.string(), z.null()]).optional(),
  clothing: z.union([z.string(), z.null()]).optional(),
  bodyType: z.union([z.string(), z.null()]).optional(),
  heightCategory: z.union([z.string(), z.null()]).optional(),
  role: z.union([z.string(), z.null()]).optional(),
  description: z.union([z.string(), z.null()]).optional(),
  isProtagonist: z.union([z.boolean(), z.null()]).optional(),
  visualDescriptionPrompt: z.union([z.string(), z.null()]).optional(),
  visualDescriptionPromptEnglish: z.union([z.string(), z.null()]).optional(),
}).passthrough();

/**
 * Remove keys from a merged-patch object that have "empty" semantics, so the
 * stored JSONB never accumulates useless empty strings / empty arrays.
 * null is treated as an explicit "remove" signal.
 */
function stripEmpty(merged: Record<string, unknown>, patchKeys: string[]): Record<string, unknown> {
  const out = { ...merged };
  for (const key of patchKeys) {
    const v = out[key];
    if (v === null) {
      delete out[key];
    } else if (typeof v === 'string' && v.trim() === '') {
      delete out[key];
    } else if (Array.isArray(v) && v.length === 0) {
      delete out[key];
    }
  }
  return out;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string; entityId: string }> },
) {
  try {
    const { bookId, entityId } = await params;
    const { user, supabase } = await requireAuthWithClient();

    const rawBody = await request.json().catch(() => ({}));
    const validation = validateBody(rawBody, characterBaseClearPatchSchema);
    if (!validation.success) return validation.response;
    const patch = validation.data as Record<string, unknown>;

    // Book ownership check
    const { data: book, error: bookErr } = await supabase
      .from('cnt_books')
      .select('id, user_id')
      .eq('id', bookId)
      .single();
    if (bookErr || !book) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }
    if (book.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Pivot existence check — entity must be linked to this book
    const pivotRepo = new BookEntityRepository(supabase);
    const pivots = await pivotRepo.loadByBookId(bookId);
    const pivot = pivots.find((p) => p.entityId === entityId);
    if (!pivot) {
      return NextResponse.json({ error: 'Entity not linked to book' }, { status: 404 });
    }

    // Load entity, merge, strip empty fields, write
    const entityRepo = new EntityRepository(supabase);
    const existing = await entityRepo.loadById(entityId, user.id);
    if (!existing) {
      return NextResponse.json({ error: 'Entity not found' }, { status: 404 });
    }
    if (existing.entityType !== 'character') {
      return NextResponse.json({ error: 'Entity is not a character' }, { status: 400 });
    }

    const merged = stripEmpty({ ...(existing.data ?? {}), ...patch }, Object.keys(patch));

    await entityRepo.update(entityId, user.id, { data: merged });

    logger.info('[characters/base] updated', {
      context: 'api/books/characters/base',
      metadata: { bookId, entityId, patchKeys: Object.keys(patch) },
    });

    // Return the merged view the client just produced — keeps provenance
    // consistent with what loadBookCharacterDetails would emit on the next
    // read (cheaper than re-loading).
    const details = await loadBookCharacterDetails(bookId, supabase);
    const detail = details.find((c) => c.name === existing.name) ?? null;

    return NextResponse.json({ success: true, data: { character: detail } });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'books/characters/base',
      apiPath: 'PATCH /api/books/[bookId]/characters/[entityId]/base',
    });
  }
}
