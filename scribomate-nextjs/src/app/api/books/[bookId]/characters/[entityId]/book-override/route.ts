/**
 * PATCH /api/books/[bookId]/characters/[entityId]/book-override
 *
 * Writes BOOK-SCOPED overrides into `cnt_book_entities.overrides` — only
 * affects how this character appears in THIS book. Entity-Base (world-
 * global) stays untouched.
 *
 * Use case: spin-off book says "Max is 20 here" while the world entity
 * says Max is 30. Flashback outfits then further override via
 * `illustration.characters[i].outfits[j].details`.
 *
 * Body: `characterOverridePatchSchema`. Same shape as the base patch, but
 * semantically only the fields passed here override Entity-Base.
 * Empty string / empty array / null → remove the override for that field,
 * letting Entity-Base shine through again.
 *
 * @since R39 phase A
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthWithClient, validateBody, handleAPIError } from '@/lib/api';
import { BookEntityRepository } from '@/repositories/book-entity.repository';
import { EntityRepository } from '@/repositories/entity.repository';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { logger } from '@/lib/logging';

/**
 * Permissive patch schema. Identity-flat fields (gender, species, age, …)
 * accept value | null at root level. Persona / Visual domain edits go
 * via nested sub-objects (`persona`, `visual`) and are deep-merged on the
 * server so two consecutive edits in the same domain don't trample each
 * other (e.g. editing traits then speakingStyle: the second edit must
 * keep the first one's value).
 *
 * null / empty string / empty array within a sub-object → clear that
 * sub-key. An empty resulting sub-object → drop the whole sub-object so
 * the entity-base value shines through again.
 */
const personaPatchSchema = z.object({
  traits: z.union([z.array(z.string()), z.null()]).optional(),
  speakingStyle: z.union([z.string(), z.null()]).optional(),
}).passthrough();

const visualPatchSchema = z.object({
  appearance: z.union([z.string(), z.null()]).optional(),
  distinctiveFeatures: z.union([z.string(), z.null()]).optional(),
  clothing: z.union([z.string(), z.null()]).optional(),
  bodyType: z.union([z.string(), z.null()]).optional(),
  heightCategory: z.union([z.string(), z.null()]).optional(),
  visualDescriptionPrompt: z.union([z.string(), z.null()]).optional(),
  visualDescriptionPromptEnglish: z.union([z.string(), z.null()]).optional(),
}).passthrough();

const characterOverrideClearPatchSchema = z.object({
  // Identity-flat
  gender: z.union([z.enum(['male', 'female', 'nonbinary', 'unknown']), z.null()]).optional(),
  species: z.union([z.string(), z.null()]).optional(),
  age: z.union([z.string(), z.null()]).optional(),
  role: z.union([z.string(), z.null()]).optional(),
  description: z.union([z.string(), z.null()]).optional(),
  isProtagonist: z.union([z.boolean(), z.null()]).optional(),
  // Schema-split sub-objects (deep-merged below)
  persona: personaPatchSchema.optional(),
  visual: visualPatchSchema.optional(),
  // Legacy flat keys (kept passthrough, never written by current UI). The
  // schema-split migration removed them from cnt_entities.data and the
  // loader ignores them entirely — but a stale UI might still send them,
  // and we don't want to fail the request.
  traits: z.union([z.array(z.string()), z.null()]).optional(),
  appearance: z.union([z.string(), z.null()]).optional(),
  distinctiveFeatures: z.union([z.string(), z.null()]).optional(),
  clothing: z.union([z.string(), z.null()]).optional(),
  bodyType: z.union([z.string(), z.null()]).optional(),
  heightCategory: z.union([z.string(), z.null()]).optional(),
  visualDescriptionPrompt: z.union([z.string(), z.null()]).optional(),
  visualDescriptionPromptEnglish: z.union([z.string(), z.null()]).optional(),
}).passthrough();

// Merge helpers live in a separate file because Next.js 16 rejects
// non-handler exports from route.ts files. See ./buildMergedOverrides.ts.
import { buildMergedOverrides } from './buildMergedOverrides';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string; entityId: string }> },
) {
  try {
    const { bookId, entityId } = await params;
    const { user, supabase } = await requireAuthWithClient();

    const rawBody = await request.json().catch(() => ({}));
    const validation = validateBody(rawBody, characterOverrideClearPatchSchema);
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

    // Find the pivot row
    const pivotRepo = new BookEntityRepository(supabase);
    const pivots = await pivotRepo.loadByBookId(bookId);
    const pivot = pivots.find((p) => p.entityId === entityId);
    if (!pivot) {
      return NextResponse.json({ error: 'Entity not linked to book' }, { status: 404 });
    }

    // Defensive: verify target entity is a character
    const entityRepo = new EntityRepository(supabase);
    const entity = await entityRepo.loadById(entityId, user.id);
    if (!entity) {
      return NextResponse.json({ error: 'Entity not found' }, { status: 404 });
    }
    if (entity.entityType !== 'character') {
      return NextResponse.json({ error: 'Entity is not a character' }, { status: 400 });
    }

    // Merge overrides: schema-split aware. Identity-flat keys shallow-merge
    // (and clear-sentinels delete the key). `persona` and `visual` deep-merge
    // their sub-keys, so two consecutive edits in the same domain don't
    // trample each other.
    const mergedOverrides = buildMergedOverrides(
      (pivot.overrides ?? {}) as Record<string, unknown>,
      patch,
    );

    await pivotRepo.update(pivot.id, { overrides: mergedOverrides });

    logger.info('[characters/book-override] updated', {
      context: 'api/books/characters/book-override',
      metadata: {
        bookId,
        entityId,
        pivotId: pivot.id,
        overrideKeys: Object.keys(mergedOverrides),
      },
    });

    // Return the merged-view CharacterDetail so the client refreshes with
    // the actual resolved state (base + override merged).
    const details = await loadBookCharacterDetails(bookId, supabase);
    const detail = details.find((c) => c.name === entity.name) ?? null;

    return NextResponse.json({ success: true, data: { character: detail } });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'books/characters/book-override',
      apiPath: 'PATCH /api/books/[bookId]/characters/[entityId]/book-override',
    });
  }
}
