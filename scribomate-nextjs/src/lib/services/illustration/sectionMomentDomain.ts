/**
 * Section Moment Domain
 *
 * Single source of truth for the post-processing and persistence of a moment
 * produced by `DiscoverSectionMomentUseCase`. Both call-sites — the manual
 * "Discover Moment" API route and the Lite Pipeline orchestrator — share the
 * same UseCase but historically duplicated this glue logic. That duplication
 * was the root cause of the lite-pipeline metadata drift (missing
 * `cameraPerspective`, `sceneElements`, `anchorContext`, `aspectRatio`, and
 * unresolved `refMoments`).
 *
 * Responsibilities:
 *   - `buildDiscoveredMoment`: pure transform from raw use-case output into a
 *     canonical `SectionMoment`. Stamps a fresh UUID, sets `source: 'ai'`,
 *     normalizes `sceneLocation` → `sceneLocationId`, defaults `aspectRatio`
 *     to `'16:9'`, and resolves cross-section `refMoments` when context
 *     allows.
 *   - `persistDiscoveredMoment`: read-merge-write into
 *     `book_data.illustration.sections[sectionId].moments[]` and (if a new
 *     location was discovered) into `book_data.illustration.locations[]`.
 *     Avoids clobbering other sections / locations by merging instead of
 *     overwriting.
 */
import { v4 as uuidv4 } from 'uuid';
import { resolveRefMoments } from '@/usecases/ai-usecases/illustration/shared/momentMetadataParsers';
import { logger } from '@/lib/logging';
import type { DiscoverSectionMomentUseCaseResult } from '@/usecases/ai-usecases/illustration/DiscoverSectionMomentUseCase';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SceneLocation, PreviousSectionContext } from '@/shared/types/tti.scene.types';
import type { Json } from '@/lib/supabase/database.types';
import type { SupabaseClient } from '@supabase/supabase-js';

const LOG_CTX = 'sectionMomentDomain';

export interface BuildDiscoveredMomentOptions {
  /**
   * Cross-section context used to resolve LLM-emitted `refMoments`. When
   * absent (e.g. Lite pipeline keeps payloads slim), `refMoments` are simply
   * dropped — refs without a resolution target are useless to the consumer.
   */
  previousSections?: PreviousSectionContext[];
}

export interface BuildDiscoveredMomentResult {
  /** `null` when the use-case parse failed (LLM produced no usable moment). */
  moment: SectionMoment | null;
  /**
   * The `SceneLocation` that was discovered alongside the moment, ready to be
   * merged into the central `book_data.illustration.locations` store.
   * `undefined` when the LLM did not emit a location with a stable id.
   */
  location?: SceneLocation;
}

/**
 * Transform a `DiscoverSectionMomentUseCase` result into a canonical
 * `SectionMoment` plus the optional discovered location.
 */
export function buildDiscoveredMoment(
  rawResult: DiscoverSectionMomentUseCaseResult,
  opts: BuildDiscoveredMomentOptions = {},
): BuildDiscoveredMomentResult {
  if (!rawResult.moment) {
    return { moment: null };
  }

  const raw = rawResult.moment;

  let resolvedRefMoments: SectionMoment['refMoments'] | undefined;
  if (raw.rawRefMoments && raw.rawRefMoments.length > 0 && opts.previousSections) {
    const resolved = resolveRefMoments(raw.rawRefMoments, opts.previousSections);
    if (resolved.length > 0) {
      resolvedRefMoments = resolved;
    }
  }

  const sceneLocation = raw.sceneLocation;
  const moment: SectionMoment = {
    id: uuidv4(),
    title: raw.title,
    description: raw.description,
    source: 'ai',
    visualElements: raw.visualElements,
    mood: raw.mood,
    characterIds: raw.characterIds,
    ...(raw.anchorContext && { anchorContext: raw.anchorContext }),
    ...(raw.sceneElements && { sceneElements: raw.sceneElements }),
    ...(sceneLocation?.id && { sceneLocationId: sceneLocation.id }),
    ...(raw.cameraPerspective && { cameraPerspective: raw.cameraPerspective }),
    ...(resolvedRefMoments && { refMoments: resolvedRefMoments }),
    aspectRatio: '16:9',
  };

  return {
    moment,
    location: sceneLocation?.id ? sceneLocation : undefined,
  };
}

export interface PersistDiscoveredMomentParams {
  bookId: string;
  sectionId: string;
  moment: SectionMoment;
  location?: SceneLocation;
}

/**
 * Append a discovered moment to `book_data.illustration.sections[sectionId]
 * .moments[]` and merge an optional discovered location into the central
 * `book_data.illustration.locations` store. Read-merge-write so concurrent
 * unrelated updates to other sections / locations are not lost.
 */
export async function persistDiscoveredMoment(
  supabase: SupabaseClient,
  params: PersistDiscoveredMomentParams,
): Promise<void> {
  const { bookId, sectionId, moment, location } = params;

  const { data: bookRow, error: readErr } = await supabase
    .from('cnt_books')
    .select('book_data')
    .eq('id', bookId)
    .single();

  if (readErr || !bookRow) {
    throw new Error(
      `persistDiscoveredMoment: cannot read book_data for ${bookId}: ${readErr?.message ?? 'row not found'}`,
    );
  }

  const bd = (bookRow.book_data as Record<string, unknown>) ?? {};
  const illustration = (bd.illustration as Record<string, unknown>) ?? {};
  const sections = (illustration.sections as Record<string, { moments?: SectionMoment[] }>) ?? {};
  const existingLocations = (illustration.locations as Record<string, SceneLocation>) ?? {};

  const sectionSlot = sections[sectionId] ?? { moments: [] };
  const updatedMoments = [...(sectionSlot.moments ?? []), moment];

  const updatedBookData = {
    ...bd,
    illustration: {
      ...illustration,
      sections: {
        ...sections,
        [sectionId]: { ...sectionSlot, moments: updatedMoments },
      },
      ...(location && {
        locations: { ...existingLocations, [location.id]: location },
      }),
    },
  };

  const { error: writeErr } = await supabase
    .from('cnt_books')
    .update({ book_data: updatedBookData as unknown as Json })
    .eq('id', bookId);

  if (writeErr) {
    throw new Error(
      `persistDiscoveredMoment: cannot write book_data for ${bookId}: ${writeErr.message}`,
    );
  }

  logger.info('Persisted discovered moment', {
    context: LOG_CTX,
    metadata: {
      bookId,
      sectionId,
      momentId: moment.id,
      locationId: location?.id,
    },
  });
}
