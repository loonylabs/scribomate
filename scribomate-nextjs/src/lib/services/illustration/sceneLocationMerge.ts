import type { SceneLocation, SceneElement } from '@/shared/types/tti.scene.types';

/**
 * Merge an incoming SceneLocation extraction into an existing one by unioning
 * persistentElements by name. First occurrence of a name wins (keeps earliest
 * visualDescription/position stable across sections). Pinned elements are
 * always preserved.
 *
 * Fixes the case where the same location appears in multiple sections and the
 * LLM returns different persistentElements sets per section — a naive
 * "longer wins" merge would drop elements only mentioned in the shorter set,
 * causing later images to show props (e.g. a window, a clock) that earlier
 * images lack.
 *
 * Originally lived under `lib/services/agent/phases/helpers/` for the
 * deleted `illustrationPhase` auto-pilot; relocated to
 * `lib/services/illustration/` in the R42-Closure-Sweep since it's pure
 * domain logic used by the manual `extract-section-moments` initiate route.
 */
export function mergeSceneLocation(
  existing: SceneLocation | undefined,
  incoming: SceneLocation,
): SceneLocation {
  if (!existing) return incoming;

  const byName = new Map<string, SceneElement>();
  for (const e of existing.persistentElements ?? []) {
    byName.set(e.name.trim().toLowerCase(), e);
  }
  for (const e of incoming.persistentElements ?? []) {
    const key = e.name.trim().toLowerCase();
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, e);
    } else if (!prev.pinnedByUser && e.pinnedByUser) {
      // Upgrade to pinned version if the incoming one is user-pinned.
      byName.set(key, e);
    }
    // Otherwise keep first occurrence (stable visualDescription/position).
  }

  return {
    ...existing,
    // Prefer the longer spatialComposition if existing lacks it.
    spatialComposition: existing.spatialComposition || incoming.spatialComposition,
    persistentElements: Array.from(byName.values()),
  };
}
