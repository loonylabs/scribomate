/**
 * Ensure Character Entities from Whiteboard-Story Concept.
 *
 * Bridges the `WhiteboardStoryConcept.{mainCharacter, supportingCharacters}`
 * shape onto the canonical character store (`cnt_entities` +
 * `cnt_book_entities`). Used as a fallback by the Rename-Entity service so
 * a rename can succeed even when the entity-row was somehow purged but the
 * concept block still names the character.
 *
 * Schema-Split: writes ONLY into Persona-Domain + Identity-flat fields via
 * `upsertCharacterPersonaData`. Concept's `appearance` field is FOLDED into
 * the `description` (Story-Domain prose) — we do NOT write into
 * `data.visual.*` from this code path because Visual-Domain content is the
 * Visual-extract pipeline's exclusive domain. Rich Visual data comes from
 * the Visual-extract LLM run at Advanced-mode-click time.
 *
 * Idempotent: existing entities are deep-merged on Persona, identity is
 * write-if-leer; existing pivots are skipped.
 *
 * @since Schema-Split (2026-05-05) — refactor of R37 helper
 */

import { upsertCharacterPersonaData } from './upsertCharacterDomain';
import { coerceGender } from '@/lib/api/schemas/entity.schemas';
import { logger } from '@/lib/logging';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';

export interface EnsureCharactersFromConceptInput {
  supabase: RepositoryClient;
  userId: string;
  bookId: string;
  worldId: string;
  concept: Pick<WhiteboardStoryConcept, 'mainCharacter' | 'supportingCharacters'>;
}

export interface EnsureCharactersFromConceptResult {
  entitiesUpserted: number;
  entitiesCreated: number;
  pivotsCreated: number;
}

/**
 * Combine the concept's free-form description and appearance hint into a
 * single Story-Domain prose seed for the entity-root description. Concept's
 * appearance is in book-language and narrative — perfectly fine to fold
 * into the description so Section-Writing has a richer character anchor.
 * The Visual-extract pipeline produces a separate, prompt-optimised
 * description in `data.visual.appearance` later.
 */
function buildDescription(args: {
  description?: string;
  appearance?: string;
  role?: string;
}): string | undefined {
  const parts = [args.description, args.appearance, args.role]
    .map((s) => s?.trim())
    .filter((s): s is string => !!s && s.length > 0);
  if (parts.length === 0) return undefined;
  // Deduplicate identical strings so role + description don't echo.
  const seen = new Set<string>();
  const unique = parts.filter((p) => {
    if (seen.has(p)) return false;
    seen.add(p);
    return true;
  });
  return unique.join(' — ');
}

export async function ensureCharactersFromConcept(
  input: EnsureCharactersFromConceptInput,
): Promise<EnsureCharactersFromConceptResult> {
  const { supabase, userId, bookId, worldId, concept } = input;

  const result: EnsureCharactersFromConceptResult = {
    entitiesUpserted: 0,
    entitiesCreated: 0,
    pivotsCreated: 0,
  };

  if (concept.mainCharacter?.name) {
    const mc = concept.mainCharacter;
    const r = await upsertCharacterPersonaData({
      supabase,
      userId,
      worldId,
      bookId,
      name: mc.name,
      description: buildDescription({
        description: mc.description,
        appearance: mc.appearance,
      }),
      persona: {
        traits: mc.traits ?? [],
        sourceUseCase: 'manual', // marks concept-direct as manual-equivalent
      },
      identity: {
        gender: coerceGender(mc.gender) ?? 'unknown',
        species: mc.species,
        isProtagonist: true,
      },
      role: 'protagonist',
      displayOrder: 0,
    });
    result.entitiesUpserted += 1;
    if (r.created) result.entitiesCreated += 1;
    if (r.pivotCreated) result.pivotsCreated += 1;
  }

  const supportingCharacters = concept.supportingCharacters ?? [];
  for (let i = 0; i < supportingCharacters.length; i++) {
    const sc = supportingCharacters[i];
    if (!sc?.name) continue;
    // sc.role in the concept is a full descriptive sentence; folded into
    // description for the entity-root.
    const r = await upsertCharacterPersonaData({
      supabase,
      userId,
      worldId,
      bookId,
      name: sc.name,
      description: buildDescription({
        description: undefined,
        appearance: sc.appearance,
        role: sc.role,
      }),
      persona: {
        traits: [],
        sourceUseCase: 'manual',
      },
      identity: {
        gender: coerceGender(sc.gender) ?? 'unknown',
        species: sc.species,
        role: sc.role,
      },
      displayOrder: i + 1,
    });
    result.entitiesUpserted += 1;
    if (r.created) result.entitiesCreated += 1;
    if (r.pivotCreated) result.pivotsCreated += 1;
  }

  logger.info('Ensured character entities from concept (schema-split)', {
    context: 'ensureCharactersFromConcept',
    metadata: { bookId, worldId, ...result },
  });

  return result;
}
