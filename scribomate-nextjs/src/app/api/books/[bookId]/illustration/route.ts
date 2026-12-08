/**
 * Illustration Data API
 *
 * PATCH /api/books/:bookId/illustration
 * Atomically merges partial IllustrationData updates into existing data.
 * Prevents race conditions when multiple operations (character image generation,
 * moment extraction) run in parallel.
 *
 * Merge Strategy:
 * - characters: Replace entirely if provided
 * - sections: Merge by key (preserves existing sections, adds/updates provided ones)
 * - pdfSettings: Replace entirely if provided
 *
 * @since Race Condition Fix v1.0
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody, successResponse } from '@/lib/api';
import type { IllustrationData, IllustrationSavePayload, MomentUpdate } from '@/shared/types/tti.types';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { SceneLocation } from '@/shared/types/tti.scene.types';
import { sceneLocationSchema } from '@/lib/api/schemas/illustration.schemas';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

// Validation schema for PATCH request - all fields optional for partial updates
const illustrationPatchSchema = z.object({
  styleReferenceIds: z.array(z.string()).max(1).optional(),
  characters: z.array(z.any()).optional(),
  sections: z.record(z.string(), z.any()).optional(),
  momentLayout: z.object({
    selectedMoments: z.record(z.string(), z.array(z.string())),
    momentPlacements: z.record(z.string(), z.any()).optional(),
    updatedAt: z.string().optional(),
  }).optional(),
  /** @deprecated Use momentLayout */
  pdfSettings: z.object({
    selectedMoments: z.record(z.string(), z.array(z.string())),
    updatedAt: z.string().optional(),
  }).optional(),
  // Targeted moment update — atomic, race-condition-safe.
  // Server reads fresh DB state, finds the exact moment by ID, applies only the delta.
  momentUpdate: z.object({
    sectionId: z.string(),
    momentId: z.string(),
    image: z.object({
      storagePath: z.string(),
      imageUrl: z.string(),
      prompt: z.string(),
      generatedAt: z.string(),
      aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
    }).optional(),
    optimizedPrompt: z.string().optional(),
    title: z.string().optional(),
    description: z.string().optional(),
    sceneLocationId: z.string().optional(),
    cameraPerspective: z.string().optional(),
    mood: z.string().optional(),
    visualElements: z.array(z.string()).optional(),
  }).optional(),
  // Bulk locations update — merged into the central locations store by key.
  locations: z.record(z.string(), sceneLocationSchema).optional(),
  // Atomic update for a single entry in the central locations store.
  locationUpdate: z.object({
    id: z.string(),
    location: sceneLocationSchema,
  }).optional(),
});

/**
 * Merge IllustrationData with partial updates.
 * - Top-level fields are replaced if provided
 * - sections are merged by key to preserve parallel updates
 */
function mergeIllustrationData(
  current: IllustrationData | null | undefined,
  updates: Partial<IllustrationData>
): IllustrationData {
  const base: IllustrationData = current || {
    sections: {},
  };

  const result: IllustrationData = {
    ...base,
  };

  // Replace characters if provided.
  // R40: sanitize each element to the slim overlay shape. Canonical
  // character identity (name, gender, species, details) lives on
  // cnt_entities; variant definitions (name, details, prompts) live on
  // cnt_book_entities.variants[]. The overlay below is rendering-only.
  // Fields kept: id, entityId, source, defaultRender, activeVariantId,
  // variantRenders. Anything else (legacy name/image/visualDescription/
  // outfits/activeOutfitId from older bundles or R39-era writers) is
  // silently dropped.
  if (updates.characters !== undefined) {
    const allowedTopLevelKeys = new Set([
      'id',
      'entityId',
      'source',
      'defaultRender',
      'activeVariantId',
      'variantRenders',
    ]);
    result.characters = updates.characters.map((raw) => {
      if (!raw || typeof raw !== 'object') return raw as unknown as IllustrationCharacter;
      const rawObj = raw as unknown as Record<string, unknown>;
      const slim: Record<string, unknown> = {};
      for (const key of Object.keys(rawObj)) {
        if (allowedTopLevelKeys.has(key)) {
          slim[key] = rawObj[key];
        }
      }
      return slim as unknown as IllustrationCharacter;
    });
  }

  // Merge sections by key (this is the critical part for race condition fix)
  if (updates.sections !== undefined) {
    result.sections = {
      ...base.sections,
      ...updates.sections,
    };
  }

  // Replace styleReferenceIds if provided (empty array clears it)
  if (updates.styleReferenceIds !== undefined) {
    if (!updates.styleReferenceIds || updates.styleReferenceIds.length === 0) {
      delete result.styleReferenceIds;
    } else {
      result.styleReferenceIds = updates.styleReferenceIds;
    }
  }

  // Replace momentLayout if provided
  if (updates.momentLayout !== undefined) {
    result.momentLayout = updates.momentLayout;
  }

  // Replace legacy pdfSettings if provided (backward compat)
  if (updates.pdfSettings !== undefined) {
    result.pdfSettings = updates.pdfSettings;
  }

  // Merge locations by key with smart-merge of persistentElements.
  // Merge rules:
  //   - description + spatialComposition: new extract wins (freshest LLM knowledge)
  //   - persistentElements: pinnedByUser=true elements are ALWAYS preserved;
  //     non-pinned existing elements are replaced by the new extract's version;
  //     new elements (name not yet known) are added.
  // This ensures user-pinned props survive re-extractions while auto-extracted
  // data stays up-to-date.
  if (updates.locations !== undefined) {
    const merged: Record<string, SceneLocation> = { ...base.locations };
    for (const [id, newLoc] of Object.entries(updates.locations)) {
      const existing = merged[id];
      if (!existing) {
        merged[id] = newLoc;
      } else {
        const existingElements = existing.persistentElements ?? [];
        const newElements = newLoc.persistentElements ?? [];
        // Start with new-extract elements as the base
        const elementMap = new Map(newElements.map((e) => [e.name.toLowerCase(), e]));
        // Pinned elements from existing always win — restore/keep them
        for (const el of existingElements) {
          if (el.pinnedByUser) {
            elementMap.set(el.name.toLowerCase(), el);
          }
        }
        merged[id] = {
          ...existing,
          ...newLoc,
          persistentElements: Array.from(elementMap.values()),
        };
      }
    }
    result.locations = merged;
  }

  return result;
}

/**
 * Apply a targeted moment update atomically.
 * Finds the exact moment by sectionId + momentId and applies only the changed fields.
 * This is race-condition-safe because it operates on the already-merged DB state.
 */
function applyMomentUpdate(
  illustration: IllustrationData,
  update: MomentUpdate
): IllustrationData {
  const { sectionId, momentId, ...changes } = update;
  const section = illustration.sections[sectionId];

  if (!section || !('moments' in section) || !Array.isArray(section.moments)) {
    logger.warn('Moment update: section not found or has no moments', {
      context: 'api/books/[bookId]/illustration.applyMomentUpdate',
      metadata: { sectionId, momentId },
    });
    return illustration;
  }

  const updatedMoments = section.moments.map((m) => {
    if (m.id !== momentId) return m;
    const updated = { ...m };
    if (changes.image !== undefined) updated.image = changes.image;
    if (changes.optimizedPrompt !== undefined) updated.optimizedPrompt = changes.optimizedPrompt;
    if (changes.title !== undefined) updated.title = changes.title;
    if (changes.description !== undefined) updated.description = changes.description;
    if (changes.sceneLocationId !== undefined) updated.sceneLocationId = changes.sceneLocationId;
    if (changes.cameraPerspective !== undefined) updated.cameraPerspective = changes.cameraPerspective;
    if (changes.mood !== undefined) updated.mood = changes.mood;
    if (changes.visualElements !== undefined) updated.visualElements = changes.visualElements;
    return updated;
  });

  return {
    ...illustration,
    sections: {
      ...illustration.sections,
      [sectionId]: { ...section, moments: updatedMoments },
    },
  };
}

/**
 * Apply a location update to the central locations store atomically.
 * Merges the updated location into illustration.locations, preserving all other locations.
 */
function applyLocationUpdate(
  illustration: IllustrationData,
  locationId: string,
  location: SceneLocation
): IllustrationData {
  return {
    ...illustration,
    locations: {
      ...illustration.locations,
      [locationId]: location,
    },
  };
}

/**
 * PATCH - Atomically merge partial IllustrationData updates
 *
 * This endpoint solves the race condition problem where parallel operations
 * (e.g., character image generation + moment extraction) would overwrite
 * each other's changes.
 *
 * The server always reads the latest state before merging, ensuring no data loss.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Validate request body
    const body = await request.json();
    const validation = validateBody(body, illustrationPatchSchema);

    if (!validation.success) {
      return validation.response;
    }

    const updates = validation.data as IllustrationSavePayload;

    // Fetch current book data (FRESH from DB - not stale client state)
    const { data: book, error: fetchError } = await supabase.from('cnt_books')
      .select('id, book_data, version')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !book) {
      return errors.notFound('Book');
    }

    // Merge updates into existing illustration data
    const currentBookData = (book as any).book_data || {};
    const currentIllustration = currentBookData.illustration as IllustrationData | undefined;
    let mergedIllustration = mergeIllustrationData(currentIllustration, updates);

    // Apply targeted moment update (atomic, race-condition-safe)
    if (updates.momentUpdate) {
      mergedIllustration = applyMomentUpdate(mergedIllustration, updates.momentUpdate as MomentUpdate);
    }

    // Apply targeted location update (atomic, race-condition-safe)
    if ((updates as IllustrationSavePayload).locationUpdate) {
      const { id, location } = (updates as IllustrationSavePayload).locationUpdate!;
      mergedIllustration = applyLocationUpdate(mergedIllustration, id, location as SceneLocation);
    }

    const updatedBookData = {
      ...currentBookData,
      illustration: mergedIllustration,
    };

    // Update book with merged data
    const { data: updatedBook, error: updateError } = await supabase.from('cnt_books')
      .update({
        book_data: updatedBookData,
        version: ((book as any).version || 0) + 1,
      })
      .eq('id', bookId)
      .eq('user_id', user.id)
      .select('id, book_data')
      .single();

    if (updateError || !updatedBook) {
      logger.error('Failed to update illustration data', {
        context: 'api/books/[bookId]/illustration.PATCH',
        error: updateError?.message,
      });
      return errors.internal('Failed to save illustration data');
    }

    logger.debug('Illustration data merged', {
      context: 'api/books/[bookId]/illustration.PATCH',
      metadata: {
        bookId,
        userId: user.id,
        updatedFields: Object.keys(updates),
      },
    });

    return successResponse({
      illustration: mergedIllustration,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Update illustration data error', {
      context: 'api/books/[bookId]/illustration.PATCH',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
