/**
 * EnrichBody helpers for character-extraction.
 *
 * Two pure functions extracted from the legacy
 * `/extract-characters/initiate` route so they can be re-used by the new
 * `CharacterExtractionPipelineOrchestrator` AND remain unit-testable.
 *
 *   - `mapCharacterDetailsToExisting` — pure transform from
 *     `CharacterDetail[]` (loader output) to the `existingCharacters`
 *     shape the Visual-extract LLM consumes. Authoritative identity
 *     fields (gender/species/role/isProtagonist) pass through 1:1 — the
 *     system prompt instructs the LLM to copy them verbatim onto the
 *     matching extracted character (regression-guard against the
 *     gender-flip bug).
 *
 *   - `enrichWithExistingCharacters` — composes the loader + the mapper
 *     into the request-body enrichment that the pipeline / route runs
 *     pre-LLM. Skips when the body already carries explicit
 *     existingCharacters (Book-Creator wizard flow), when bookId is
 *     missing, when the DB returns zero entities, and when the loader
 *     throws (defensive — Visual-extract must not crash on a flaky DB
 *     read).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logging';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

export interface ExistingCharacterForLLM {
  id: string;
  name: string;
  /**
   * Description / traits are filled by `mapCharacterDetailsToExisting`
   * with sane fallbacks ('' / []), but typed as optional so the type is
   * a structural subtype of the loose Zod-schema validated body shape.
   */
  description?: string;
  traits?: string[];
  gender?: CharacterDetail['gender'];
  species?: string;
  role?: string;
  isProtagonist?: boolean;
}

export function mapCharacterDetailsToExisting(
  details: CharacterDetail[],
): ExistingCharacterForLLM[] {
  return details.map((c) => ({
    id: c.entityId ?? c.name,
    name: c.name,
    description: c.description ?? '',
    traits: c.traits ?? [],
    gender: c.gender,
    species: c.species,
    role: c.role,
    isProtagonist: c.isProtagonist,
  }));
}

/**
 * Minimal body shape this helper touches — structurally compatible with the
 * Zod-validated request body so the route / orchestrator can pass their
 * full body in without an explicit cast.
 */
export interface EnrichBodyMinimum {
  bookId?: string;
  existingCharacters?: Array<{
    id: string;
    name: string;
    description?: string;
    traits?: string[];
    gender?: string;
    species?: string;
    role?: string;
    isProtagonist?: boolean;
  }>;
}

export async function enrichWithExistingCharacters<TBody extends EnrichBodyMinimum>(
  body: TBody,
  loader: (bookId: string, supabase: SupabaseClient) => Promise<CharacterDetail[]>,
  supabase: SupabaseClient,
): Promise<TBody> {
  if (!body.bookId) return body;
  if (Array.isArray(body.existingCharacters) && body.existingCharacters.length > 0) {
    return body;
  }
  try {
    const details = await loader(body.bookId, supabase);
    if (details.length === 0) return body;
    return { ...body, existingCharacters: mapCharacterDetailsToExisting(details) };
  } catch (err) {
    logger.warn('[extract-characters] enrichBody failed — proceeding without existing-character hint', {
      context: 'extract-characters/enrichBody',
      metadata: { bookId: body.bookId, error: err instanceof Error ? err.message : String(err) },
    });
    return body;
  }
}
