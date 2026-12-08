/**
 * Shared metadata parsers for moment enrichment.
 *
 * Pure functions used by both ExtractSectionMomentsUseCase and
 * DiscoverSectionMomentUseCase to parse and validate the new
 * metadata fields (sceneElements, sceneLocation, refMoments)
 * from raw LLM JSON output.
 */

import type {
  SceneElement,
  SceneLocation,
  MomentRefElementCategory,
  PreviousSectionContext,
} from '@/shared/types/tti.scene.types';
import type {
  MomentRef,
  LegacyMomentRef,
} from '@/shared/types/tti.scene.types';
import { logger } from '@/lib/logging';

const VALID_CATEGORIES: MomentRefElementCategory[] = [
  'character', 'object', 'environment', 'lighting', 'texture',
];

const MAX_SCENE_ELEMENTS = 10;

/**
 * Parse and validate sceneElements from raw LLM output.
 * Returns spread-ready object: { sceneElements: [...] } or {}.
 */
export function parseSceneElements(
  raw: unknown
): { sceneElements: SceneElement[] } | Record<string, never> {
  if (!Array.isArray(raw) || raw.length === 0) {
    return {};
  }

  const elements: SceneElement[] = raw
    .filter((item): item is Record<string, unknown> =>
      item !== null && typeof item === 'object' &&
      typeof (item as Record<string, unknown>).name === 'string' &&
      typeof (item as Record<string, unknown>).visualDescription === 'string'
    )
    .map((item) => ({
      name: String(item.name).trim(),
      visualDescription: String(item.visualDescription).trim(),
      category: VALID_CATEGORIES.includes(item.category as MomentRefElementCategory)
        ? (item.category as MomentRefElementCategory)
        : 'object',
    }))
    .filter((e) => e.name.length > 0 && e.visualDescription.length > 0)
    .slice(0, MAX_SCENE_ELEMENTS);

  return elements.length > 0 ? { sceneElements: elements } : {};
}

/**
 * Normalize a string to a valid slug (lowercase, hyphens, alphanumeric only).
 */
function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Parse and validate sceneLocation from raw LLM output.
 * Normalizes the id to a valid slug.
 * Also parses persistentElements if present.
 * Returns spread-ready object: { sceneLocation: {...} } or {}.
 */
export function parseSceneLocation(
  raw: unknown
): { sceneLocation: SceneLocation } | Record<string, never> {
  if (!raw || typeof raw !== 'object') {
    return {};
  }

  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' ? toSlug(obj.id) : '';
  const name = typeof obj.name === 'string' ? String(obj.name).trim() : '';
  const description = typeof obj.description === 'string' ? String(obj.description).trim() : '';

  if (!id || !name) {
    return {};
  }

  const location: SceneLocation = { id, name, description };

  // Preserve spatialComposition (verbal floor plan with camera position)
  if (typeof obj.spatialComposition === 'string' && obj.spatialComposition.trim()) {
    location.spatialComposition = obj.spatialComposition.trim();
  }

  if (Array.isArray(obj.persistentElements)) {
    const parsedElements = parseSceneElements(obj.persistentElements);
    if (parsedElements.sceneElements) {
      location.persistentElements = parsedElements.sceneElements;
    }
  }

  return {
    sceneLocation: location,
  };
}

/**
 * Parse and validate raw refMoments from LLM output (index-based).
 * Filters out entries with non-numeric indices.
 * Returns spread-ready object: { rawRefMoments: [...] } or {}.
 */
export function parseRawRefMoments(
  raw: unknown
): { rawRefMoments: LegacyMomentRef[] } | Record<string, never> {
  if (!Array.isArray(raw) || raw.length === 0) {
    return {};
  }

  const refs: LegacyMomentRef[] = raw
    .filter((item): item is Record<string, unknown> =>
      item !== null && typeof item === 'object' &&
      typeof (item as Record<string, unknown>).sectionIndex === 'number' &&
      typeof (item as Record<string, unknown>).momentIndex === 'number'
    )
    .map((item) => ({
      sectionIndex: item.sectionIndex as number,
      momentIndex: item.momentIndex as number,
      reason: typeof item.reason === 'string' ? String(item.reason).trim() : '',
    }));

  return refs.length > 0 ? { rawRefMoments: refs } : {};
}

/**
 * Resolve raw index-based LLM refs to stable ID-based MomentRef[].
 *
 * @param rawRefs - Index-based refs from LLM output
 * @param previousSections - Previously extracted sections with moment IDs
 * @param sameBatchMoments - Moments from the same batch (current section), for intra-section refs
 * @param currentSectionId - UUID of the current section (for intra-section refs)
 * @param currentSectionIndex - 0-based index of the current section
 * @returns Resolved ID-based MomentRef[] (unresolvable refs are silently dropped)
 */
export function resolveRefMoments(
  rawRefs: LegacyMomentRef[],
  previousSections?: PreviousSectionContext[],
  sameBatchMoments?: Array<{ id: string; momentIndex: number }>,
  currentSectionId?: string,
  currentSectionIndex?: number,
): MomentRef[] {
  const resolved: MomentRef[] = [];

  for (const raw of rawRefs) {
    // Intra-section reference (same batch)
    if (
      currentSectionIndex !== undefined &&
      raw.sectionIndex === currentSectionIndex &&
      sameBatchMoments &&
      currentSectionId
    ) {
      const batchMoment = sameBatchMoments.find((m) => m.momentIndex === raw.momentIndex);
      if (batchMoment) {
        resolved.push({
          momentId: batchMoment.id,
          sectionId: currentSectionId,
          reason: raw.reason,
        });
      } else {
        logger.warn('[resolveRefMoments] Same-batch moment not found', {
          context: 'resolveRefMoments',
          metadata: { sectionIndex: raw.sectionIndex, momentIndex: raw.momentIndex },
        });
      }
      continue;
    }

    // Cross-section reference
    if (!previousSections) {
      logger.warn('[resolveRefMoments] No previousSections for cross-section ref', {
        context: 'resolveRefMoments',
        metadata: { sectionIndex: raw.sectionIndex, momentIndex: raw.momentIndex },
      });
      continue;
    }

    const section = previousSections.find((s) => s.sectionIndex === raw.sectionIndex);
    if (!section || !section.sectionId) {
      logger.warn('[resolveRefMoments] Section not found or missing sectionId', {
        context: 'resolveRefMoments',
        metadata: { sectionIndex: raw.sectionIndex },
      });
      continue;
    }

    const moment = section.moments[raw.momentIndex];
    if (!moment || !moment.id) {
      logger.warn('[resolveRefMoments] Moment not found or missing id', {
        context: 'resolveRefMoments',
        metadata: { sectionIndex: raw.sectionIndex, momentIndex: raw.momentIndex },
      });
      continue;
    }

    resolved.push({
      momentId: moment.id,
      sectionId: section.sectionId,
      reason: raw.reason,
    });
  }

  return resolved;
}

/**
 * Type guard to check if a ref is in legacy index-based format.
 * Used for backward-compatible display of old persisted data.
 */
export function isLegacyMomentRef(ref: MomentRef | LegacyMomentRef): ref is LegacyMomentRef {
  return 'sectionIndex' in ref && 'momentIndex' in ref && !('momentId' in ref);
}
