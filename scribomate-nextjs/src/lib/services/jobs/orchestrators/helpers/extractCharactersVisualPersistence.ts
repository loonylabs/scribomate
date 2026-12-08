/**
 * Visual-Extract Domain-Persistence Helper
 *
 * Extracted from the inline `domainPersistence` callback that used to live
 * directly in `src/app/api/ai/illustration/extract-characters/initiate/route.ts`.
 * Now reusable from both:
 *   - the legacy single-call route (during the migration window — soon to be
 *     deleted), and
 *   - the new `CharacterExtractionPipelineOrchestrator` Visual-child step.
 *
 * Side-effects:
 *   - Ensures the book has a world (`ensureBookHasWorld`)
 *   - Upserts every extracted character into `cnt_entities` (Visual domain
 *     only — Persona stays untouched, identity is `write-if-leer`)
 *   - Maintains the `cnt_book_entities` pivot via `upsertCharacterVisualData`
 *
 * Returns the wide LLM extract rewritten to slim `IllustrationCharacter[]`
 * overlays — the only shape the frontend ever sees.
 */

import { ensureBookHasWorld } from '@/lib/services/entities/ensureBookHasWorld';
import { upsertCharacterVisualData } from '@/lib/services/entities/upsertCharacterDomain';
import { coerceGender } from '@/lib/api/schemas/entity.schemas';
import { logger } from '@/lib/logging';
import type { SupabaseServiceClient } from '@/lib/services/jobs/types';
import type { ExtractedCharacter } from '@/usecases/ai-usecases/illustration/ExtractCharactersUnifiedUseCase';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';

/**
 * Minimal request body shape this helper needs. Loose so callers can pass
 * the validated body of `extractCharactersUnifiedRequestSchema` directly
 * without an explicit cast.
 */
export interface VisualPersistenceBodyShape {
  bookId?: string;
  storyTitle: string;
  mainCharacter?: {
    name: string;
    gender?: string;
    species?: string;
    appearance?: string;
  };
  supportingCharacters?: Array<{
    name: string;
    gender?: string;
    species?: string;
    appearance?: string;
  }>;
}

export interface VisualPersistenceResult {
  /** Wide LLM extract — same characters[] but rewritten to slim overlays. */
  result: { characters: IllustrationCharacter[] } & Record<string, unknown>;
  /** Original LLM-side extracted characters (with their generated IDs). */
  extracted: ExtractedCharacter[];
  /** ExtractedCharacter.id → cnt_entities.id (post-upsert). */
  entityIdByExtractedId: Map<string, string>;
  /** World scope used for the upserts. */
  worldId?: string;
}

const normalise = (s: string) => s.trim().toLowerCase();

export async function persistVisualExtraction(
  data: { characters?: ExtractedCharacter[] } & Record<string, unknown>,
  body: VisualPersistenceBodyShape,
  userId: string,
  supabase: SupabaseServiceClient,
): Promise<VisualPersistenceResult> {
  const bookId = body.bookId;
  const extracted = data.characters ?? [];

  if (!bookId || extracted.length === 0) {
    return {
      result: { ...data, characters: [] as IllustrationCharacter[] },
      extracted,
      entityIdByExtractedId: new Map(),
      worldId: undefined,
    };
  }

  const { worldId } = await ensureBookHasWorld({
    supabase,
    userId,
    bookId,
    bookTitle: body.storyTitle,
  });

  // Build maps from the structured concept-input on the request body. These
  // are stronger source-of-truth than what the LLM extracted from prose.
  const genderByName = new Map<string, string | undefined>();
  const speciesByName = new Map<string, string | undefined>();
  const appearanceByName = new Map<string, string | undefined>();

  if (body.mainCharacter?.name) {
    genderByName.set(normalise(body.mainCharacter.name), body.mainCharacter.gender);
    speciesByName.set(normalise(body.mainCharacter.name), body.mainCharacter.species);
    appearanceByName.set(normalise(body.mainCharacter.name), body.mainCharacter.appearance);
  }
  for (const sc of body.supportingCharacters ?? []) {
    if (!sc?.name) continue;
    genderByName.set(normalise(sc.name), sc.gender);
    speciesByName.set(normalise(sc.name), sc.species);
    appearanceByName.set(normalise(sc.name), sc.appearance);
  }

  // Pre-load the world's character entities once; passed to every upsert
  // call to avoid N×loadByType.
  const { EntityRepository } = await import('@/repositories/entity.repository');
  const existingEntities = await new EntityRepository(supabase).loadByType(
    worldId,
    userId,
    'character',
  );

  const entityIdByExtractedId = new Map<string, string>();
  let upserted = 0;

  for (let i = 0; i < extracted.length; i++) {
    const c = extracted[i];
    if (!c?.name) continue;
    const key = normalise(c.name);
    const bodyGender = coerceGender(genderByName.get(key));
    const extractedGender = coerceGender(c.gender);
    const gender = bodyGender ?? extractedGender ?? 'unknown';
    const species = speciesByName.get(key) ?? c.species;
    const appearance = appearanceByName.get(key) ?? c.details?.appearance;
    const isProtagonist = i === 0;

    const { entity } = await upsertCharacterVisualData({
      supabase,
      userId,
      worldId,
      bookId,
      name: c.name,
      visual: {
        appearance,
        bodyType: c.details?.bodyType,
        clothing: c.details?.clothing,
        distinctiveFeatures: c.details?.distinctiveFeatures,
        heightCategory: c.details?.heightCategory,
      },
      identity: {
        gender,
        species,
        isProtagonist,
      },
      role: isProtagonist ? 'protagonist' : undefined,
      displayOrder: i,
      existingEntities,
    });
    entityIdByExtractedId.set(c.id, entity.id);
    upserted += 1;
  }

  const slimOverlays: IllustrationCharacter[] = extracted
    .filter((c) => c?.name)
    .map((c): IllustrationCharacter => ({
      id: c.id,
      entityId: entityIdByExtractedId.get(c.id),
      source: c.source,
      defaultRender: { visualDescription: c.visualDescription },
    }));

  logger.info('[persistVisualExtraction] synced extracted characters', {
    context: 'persistVisualExtraction',
    metadata: { bookId, worldId, upserted, extractedCount: extracted.length },
  });

  return {
    result: { ...data, characters: slimOverlays },
    extracted,
    entityIdByExtractedId,
    worldId,
  };
}
