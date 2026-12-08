/**
 * TTI Moment Helper Functions
 *
 * Runtime type guards and utilities for moment data.
 * Separated from tti.moment.types.ts so that adding new moment types
 * does not trigger test cascades (pure type changes → 0 tests via vitest --changed).
 *
 * @see tti.moment.types.ts for moment type definitions
 */

import type { SectionMoment, SectionIllustration, SectionImage } from './tti.moment.types';
import type { SceneLocation } from './tti.scene.types';

/**
 * Type guard to check if section data is the new SectionIllustration format.
 */
export function isSectionIllustration(
  data: SectionIllustration | SectionImage | undefined
): data is SectionIllustration {
  return data !== undefined && 'moments' in data && Array.isArray(data.moments);
}

/**
 * Type guard to check if section data is the legacy SectionImage format.
 */
export function isLegacySectionImage(
  data: SectionIllustration | SectionImage | undefined
): data is SectionImage {
  return data !== undefined && 'prompt' in data && !('moments' in data);
}

/**
 * Resolve the SceneLocation for a moment from the central locations store.
 * Returns undefined if neither a sceneLocationId nor a legacy sceneLocation is present.
 */
export function getSceneLocation(
  moment: SectionMoment,
  locations: Record<string, SceneLocation> | undefined
): SceneLocation | undefined {
  if (moment.sceneLocationId && locations) {
    return locations[moment.sceneLocationId];
  }
  return undefined;
}
