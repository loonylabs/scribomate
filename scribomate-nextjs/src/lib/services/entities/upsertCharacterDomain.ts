/**
 * Domain-aware character upserts — used by the Persona- and Visual-
 * extract pipelines to write into `cnt_entities.data` without trampling
 * each other's domain.
 *
 * Why this exists: `upsertCharacterEntity` does shallow-merge on the
 * full `data` JSONB. That's fine for its original purpose (whiteboard-
 * concept-extract that owns the whole shape), but the schema-split
 * means we now have two pipelines writing into the SAME `data` object —
 * Persona writes `data.persona.*`, Visual writes `data.visual.*`. A
 * shallow-merge would let the Visual pipeline replace the entire
 * `data.persona` sub-object on every run, which is exactly the race-
 * condition the schema split is supposed to eliminate.
 *
 * Two helpers, mirror-image:
 *   - `upsertCharacterVisualData` — visual-extract pipeline
 *   - `upsertCharacterPersonaData` — persona-extract pipeline
 *
 * Both:
 *   - Find-or-create the entity (same lookup as `upsertCharacterEntity`)
 *   - Deep-merge the relevant sub-object so existing keys not in `incoming`
 *     are preserved
 *   - Touch identity-flat fields (species, gender, age, role, isProtagonist)
 *     only if they are currently empty on the existing entity (write-if-leer)
 *   - NEVER write into the other pipeline's sub-object
 *   - Maintain the cnt_book_entities pivot
 *
 * Description on entity-root is treated specially:
 *   - Persona writes it always (it's a Story-Domain prose seed)
 *   - Visual never writes it
 *
 * @since Schema-Split (2026-05-05)
 */

import { EntityRepository } from '@/repositories/entity.repository';
import { BookEntityRepository } from '@/repositories/book-entity.repository';
import { logger } from '@/lib/logging';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';
import type { Entity } from '@/types/ScribomateBookData';
import type { Gender } from '@/lib/api/schemas/entity.schemas';

function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Shape of the existing `data` JSONB after schema-split migration. */
interface CharacterDataShape {
  // Identity (flat)
  species?: string;
  gender?: Gender | string;
  age?: string;
  role?: string;
  isProtagonist?: boolean;
  description?: string;
  // Sub-objects
  persona?: Record<string, unknown>;
  visual?: Record<string, unknown>;
  // Anything else (Book-Creator-Wizard fields, _compression, …)
  [key: string]: unknown;
}

interface IdentityCues {
  species?: string;
  gender?: Gender | string;
  age?: string;
  role?: string;
  isProtagonist?: boolean;
}

/**
 * Apply identity-cues with write-if-leer semantics. Existing values win
 * over incoming. Returns a new object — does not mutate input.
 */
function applyIdentityIfEmpty(
  existing: CharacterDataShape,
  incoming: IdentityCues,
): CharacterDataShape {
  const out: CharacterDataShape = { ...existing };
  for (const key of ['species', 'gender', 'age', 'role'] as const) {
    const cur = existing[key];
    const inc = incoming[key];
    if (typeof cur !== 'string' || cur.trim().length === 0) {
      if (typeof inc === 'string' && inc.trim().length > 0) {
        out[key] = inc;
      }
    }
  }
  // isProtagonist is boolean — write if existing is undefined.
  if (typeof existing.isProtagonist !== 'boolean' && typeof incoming.isProtagonist === 'boolean') {
    out.isProtagonist = incoming.isProtagonist;
  }
  return out;
}

interface VisualUpsertInput {
  supabase: RepositoryClient;
  userId: string;
  worldId: string;
  bookId?: string;
  name: string;
  /**
   * Visual-domain fields. All optional — only present keys are merged.
   * `sourceUseCase` and `updatedAt` are auto-set unless overridden.
   */
  visual: {
    appearance?: string;
    bodyType?: string;
    clothing?: string;
    distinctiveFeatures?: string;
    heightCategory?: string;
    visualDescriptionPrompt?: string;
    visualDescriptionPromptEnglish?: string;
    sourceUseCase?: string;
  };
  /** Identity hints — applied write-if-leer only. */
  identity?: IdentityCues;
  role?: string;
  displayOrder?: number;
  /**
   * Optional pre-loaded character entities for the world. When the caller
   * upserts multiple characters in a loop (route domainPersistence,
   * pipeline phase), passing the same list to every call avoids the
   * O(N×characters) loadByType round-trip. The helper falls back to a
   * single loadByType when this is omitted.
   */
  existingEntities?: Entity[];
}

export interface VisualUpsertResult {
  entity: Entity;
  created: boolean;
  pivotCreated: boolean;
}

export async function upsertCharacterVisualData(
  input: VisualUpsertInput,
): Promise<VisualUpsertResult> {
  const { supabase, userId, worldId, bookId, name, visual, identity, role, displayOrder, existingEntities } = input;

  const entityRepo = new EntityRepository(supabase);
  const pivotRepo = new BookEntityRepository(supabase);

  const existing = existingEntities ?? await entityRepo.loadByType(worldId, userId, 'character');
  const normalized = normalizeName(name);
  const match = existing.find((e) => normalizeName(e.name) === normalized);

  let entity: Entity;
  let created = false;

  // Build the visual sub-object: deep-merge existing.visual + incoming visual.
  const matchData = (match?.data ?? {}) as CharacterDataShape;
  const existingVisual = (matchData.visual && typeof matchData.visual === 'object')
    ? (matchData.visual as Record<string, unknown>)
    : {};
  const visualIncoming: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(visual)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.trim().length === 0) continue;
    visualIncoming[k] = v;
  }
  const mergedVisual = {
    ...existingVisual,
    ...visualIncoming,
    sourceUseCase: visual.sourceUseCase ?? existingVisual.sourceUseCase ?? 'extract-character-visual',
    updatedAt: new Date().toISOString(),
  };

  // Identity write-if-leer — uses existing data as source-of-truth.
  const idApplied = applyIdentityIfEmpty(matchData, identity ?? {});

  const finalData: CharacterDataShape = {
    ...idApplied,
    visual: mergedVisual,
    // Persona stays exactly as it was on the existing record (or absent on create).
  };

  if (match) {
    entity = await entityRepo.update(match.id, userId, {
      data: finalData as Record<string, unknown>,
      // Description on entity-root is NOT written by Visual-extract.
    });
    logger.debug('Character visual data upserted (existing)', {
      context: 'upsertCharacterVisualData',
      metadata: { entityId: entity.id, name, visualKeys: Object.keys(visualIncoming) },
    });
  } else {
    entity = await entityRepo.create({
      userId,
      worldId,
      entityType: 'character',
      name,
      // Description left undefined on create — Persona-extract owns it.
      data: finalData as Record<string, unknown>,
    });
    created = true;
    logger.info('Character entity created (visual-extract)', {
      context: 'upsertCharacterVisualData',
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
    }
  }

  return { entity, created, pivotCreated };
}

interface PersonaUpsertInput {
  supabase: RepositoryClient;
  userId: string;
  worldId: string;
  bookId?: string;
  name: string;
  /**
   * Story-Domain prose seed. Persona-extract owns this — written on every
   * call (it's the canonical Story-Domain description). Visual-extract
   * never touches it.
   */
  description?: string;
  /**
   * Persona-domain fields. All optional — only present keys are merged.
   * `sourceUseCase` and `updatedAt` are auto-set unless overridden.
   */
  persona: {
    traits?: string[];
    speakingStyle?: string;
    sourceUseCase?: string;
  };
  /** Identity hints — applied write-if-leer only. */
  identity?: IdentityCues;
  role?: string;
  displayOrder?: number;
  /**
   * Optional pre-loaded character entities for the world (see Visual
   * variant for rationale). Avoids N×loadByType in batch loops.
   */
  existingEntities?: Entity[];
}

export interface PersonaUpsertResult {
  entity: Entity;
  created: boolean;
  pivotCreated: boolean;
}

export async function upsertCharacterPersonaData(
  input: PersonaUpsertInput,
): Promise<PersonaUpsertResult> {
  const { supabase, userId, worldId, bookId, name, description, persona, identity, role, displayOrder, existingEntities } = input;

  const entityRepo = new EntityRepository(supabase);
  const pivotRepo = new BookEntityRepository(supabase);

  const existing = existingEntities ?? await entityRepo.loadByType(worldId, userId, 'character');
  const normalized = normalizeName(name);
  const match = existing.find((e) => normalizeName(e.name) === normalized);

  let entity: Entity;
  let created = false;

  const matchData = (match?.data ?? {}) as CharacterDataShape;
  const existingPersona = (matchData.persona && typeof matchData.persona === 'object')
    ? (matchData.persona as Record<string, unknown>)
    : {};
  const personaIncoming: Record<string, unknown> = {};
  if (Array.isArray(persona.traits) && persona.traits.length > 0) {
    personaIncoming.traits = persona.traits;
  }
  if (typeof persona.speakingStyle === 'string' && persona.speakingStyle.trim().length > 0) {
    personaIncoming.speakingStyle = persona.speakingStyle;
  }
  const mergedPersona = {
    ...existingPersona,
    ...personaIncoming,
    sourceUseCase: persona.sourceUseCase ?? 'extract-character-persona',
    updatedAt: new Date().toISOString(),
  };

  const idApplied = applyIdentityIfEmpty(matchData, identity ?? {});

  const finalData: CharacterDataShape = {
    ...idApplied,
    persona: mergedPersona,
    // Visual stays exactly as it was on the existing record (or absent on create).
  };

  if (match) {
    entity = await entityRepo.update(match.id, userId, {
      data: finalData as Record<string, unknown>,
      // Persona-extract OWNS entity-root description (Story-Domain prose).
      description: description ?? match.description,
    });
    logger.debug('Character persona data upserted (existing)', {
      context: 'upsertCharacterPersonaData',
      metadata: { entityId: entity.id, name, personaKeys: Object.keys(personaIncoming) },
    });
  } else {
    entity = await entityRepo.create({
      userId,
      worldId,
      entityType: 'character',
      name,
      description,
      data: finalData as Record<string, unknown>,
    });
    created = true;
    logger.info('Character entity created (persona-extract)', {
      context: 'upsertCharacterPersonaData',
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
    }
  }

  return { entity, created, pivotCreated };
}
