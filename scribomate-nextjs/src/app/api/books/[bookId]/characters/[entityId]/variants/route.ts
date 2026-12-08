/**
 * PATCH /api/books/[bookId]/characters/[entityId]/variants
 *
 * CRUD over book-scoped character variants (`cnt_book_entities.variants[]`).
 * A variant is a named appearance-mode of a character ("Pyjama-Max",
 * "Kind-Max", …) whose `details` override the entity base + book-override
 * layers when the variant is active for rendering.
 *
 * Single PATCH endpoint with an `action` discriminator to keep the UI's
 * optimistic-update path simple — no need to juggle three different HTTP
 * verbs on the client. Payload shapes:
 *
 *   { action: 'create', variant: { id?, name, details?, visualDescriptionPrompt?, ... } }
 *     → appends to variants[]. Generates id if missing. Returns the created
 *       variant.
 *
 *   { action: 'update', variantId, patch: Partial<CharacterVariant> }
 *     → shallow-merges patch onto the matching variant. Returns the updated
 *       variant.
 *
 *   { action: 'delete', variantId }
 *     → removes the matching variant. Returns { deleted: true }.
 *     Note: associated rendering artefacts in
 *     `book_data.illustration.characters[i].variantRenders[variantId]` are
 *     cleaned up separately by the illustration-overlay PATCH; this route
 *     does not touch the overlay.
 *
 * Ownership: the book must belong to the authenticated user, and the
 * entity must be linked to that book via `cnt_book_entities`.
 *
 * @since R40 (2026-04-19)
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { requireAuthWithClient, validateBody, handleAPIError } from '@/lib/api';
import { BookEntityRepository } from '@/repositories/book-entity.repository';
import {
  characterVariantSchema,
  type CharacterVariant,
} from '@/lib/api/schemas/entity.schemas';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';

// Create accepts the variant without id; the server generates one.
const createSchema = z.object({
  action: z.literal('create'),
  variant: characterVariantSchema.omit({ id: true }).extend({
    id: z.string().uuid().optional(),
  }),
});

const updateSchema = z.object({
  action: z.literal('update'),
  variantId: z.string().uuid(),
  /**
   * Patch payload. Top-level fields use `characterVariantSchema.partial()`;
   * `details` is pre-processed to accept `null` as "delete this detail key"
   * because the modal's X-button sends `{ details: { age: null } }` to clear
   * a variant-scoped override. Zod's base `z.string()` would reject null.
   */
  patch: z.object({
    name: z.string().optional(),
    visualDescriptionPrompt: z.string().optional(),
    visualDescriptionPromptEnglish: z.string().optional(),
    voiceOverride: z
      .object({
        voice: z.string(),
        stylePromptHint: z.string().optional(),
      })
      .optional(),
    // Accept null per key so the client can clear individual fields.
    // Values get normalised below before the merge write.
    details: z.record(z.string(), z.union([z.string(), z.null()])).optional(),
  }),
});

const deleteSchema = z.object({
  action: z.literal('delete'),
  variantId: z.string().uuid(),
});

const variantsPatchSchema = z.discriminatedUnion('action', [
  createSchema,
  updateSchema,
  deleteSchema,
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string; entityId: string }> },
) {
  try {
    const { bookId, entityId } = await params;
    const { user, supabase } = await requireAuthWithClient();

    const rawBody = await request.json().catch(() => ({}));
    const validation = validateBody(rawBody, variantsPatchSchema);
    if (!validation.success) return validation.response;
    const body = validation.data;

    // Ownership check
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

    // Pivot lookup — entity must be linked to this book
    const pivotRepo = new BookEntityRepository(supabase);
    const pivots = await pivotRepo.loadByBookId(bookId);
    const pivot = pivots.find((p) => p.entityId === entityId);
    if (!pivot) {
      return NextResponse.json({ error: 'Entity not linked to book' }, { status: 404 });
    }

    // Read current variants directly — pivot repo doesn't surface the column yet.
    const { data: pivotRow, error: pivotReadErr } = await supabase
      .from('cnt_book_entities')
      .select('variants')
      .eq('book_id', bookId)
      .eq('entity_id', entityId)
      .single();
    if (pivotReadErr || !pivotRow) {
      return NextResponse.json({ error: 'Pivot row read failed' }, { status: 500 });
    }

    const current: CharacterVariant[] = Array.isArray(pivotRow.variants)
      ? (pivotRow.variants as unknown as CharacterVariant[])
      : [];

    let next: CharacterVariant[];
    let responsePayload: Record<string, unknown>;

    switch (body.action) {
      case 'create': {
        const id = body.variant.id ?? randomUUID();
        if (current.some((v) => v.id === id)) {
          return NextResponse.json(
            { error: `Variant with id ${id} already exists` },
            { status: 409 },
          );
        }
        const created: CharacterVariant = {
          ...body.variant,
          id,
        };
        next = [...current, created];
        responsePayload = { variant: created };
        break;
      }
      case 'update': {
        const idx = current.findIndex((v) => v.id === body.variantId);
        if (idx === -1) {
          return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
        }
        // Shallow-merge patch onto existing variant; omit id from patch scope.
        // `details` gets a key-by-key merge with explicit null → delete
        // semantics so the UI's "X" button on a variant-override can remove a
        // single field (e.g. `age`) without wiping the whole details block.
        const existing = current[idx];
        const patch = body.patch;
        let mergedDetails = existing.details;
        if (patch.details) {
          const nextDetails: Record<string, unknown> = { ...(existing.details ?? {}) };
          for (const [k, v] of Object.entries(patch.details)) {
            if (v === null || v === '') {
              delete nextDetails[k];
            } else {
              nextDetails[k] = v;
            }
          }
          mergedDetails = Object.keys(nextDetails).length > 0
            ? (nextDetails as typeof existing.details)
            : undefined;
        }
        const updated: CharacterVariant = {
          ...existing,
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.visualDescriptionPrompt !== undefined && { visualDescriptionPrompt: patch.visualDescriptionPrompt }),
          ...(patch.visualDescriptionPromptEnglish !== undefined && { visualDescriptionPromptEnglish: patch.visualDescriptionPromptEnglish }),
          ...(patch.voiceOverride !== undefined && { voiceOverride: patch.voiceOverride }),
          details: mergedDetails,
          id: existing.id,
        };
        next = [...current];
        next[idx] = updated;
        responsePayload = { variant: updated };
        break;
      }
      case 'delete': {
        const exists = current.some((v) => v.id === body.variantId);
        if (!exists) {
          return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
        }
        next = current.filter((v) => v.id !== body.variantId);
        responsePayload = { deleted: true, variantId: body.variantId };
        break;
      }
    }

    const { error: updateErr } = await supabase
      .from('cnt_book_entities')
      .update({ variants: next as unknown as Json })
      .eq('book_id', bookId)
      .eq('entity_id', entityId);

    if (updateErr) {
      logger.error('[characters/variants] write failed', {
        context: 'api/books/characters/variants',
        error: updateErr.message,
        metadata: { bookId, entityId, action: body.action },
      });
      return NextResponse.json({ error: 'Variant write failed' }, { status: 500 });
    }

    logger.info('[characters/variants] ok', {
      context: 'api/books/characters/variants',
      metadata: { bookId, entityId, action: body.action, count: next.length },
    });

    return NextResponse.json({
      success: true,
      data: { ...responsePayload, variants: next },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'books/characters/variants',
      apiPath: 'PATCH /api/books/[bookId]/characters/[entityId]/variants',
    });
  }
}
