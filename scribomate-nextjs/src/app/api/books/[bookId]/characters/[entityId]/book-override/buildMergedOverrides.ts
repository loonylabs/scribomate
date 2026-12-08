/**
 * Pure deep-merge helpers for the book-override PATCH endpoint.
 *
 * Lives in a separate file (not next to the route) because Next.js 16 rejects
 * non-handler exports from `route.ts` files at build-time. Both the route
 * and the unit test import from here.
 */

/** Returns true when `v` is the "clear this field" sentinel (null / "" / []). */
export function isClearSentinel(v: unknown): boolean {
  if (v === null) return true;
  if (typeof v === 'string' && v.trim() === '') return true;
  if (Array.isArray(v) && v.length === 0) return true;
  return false;
}

/**
 * Deep-merge a sub-object patch (persona | visual). Existing sub-keys
 * survive when not in the patch; sentinels in the patch clear specific
 * sub-keys; an empty resulting sub-object signals "drop the whole
 * sub-object" to the caller (returns null).
 */
export function mergeSubObject(
  existing: unknown,
  patch: Record<string, unknown>,
): Record<string, unknown> | null {
  const base = (existing && typeof existing === 'object' && !Array.isArray(existing))
    ? { ...(existing as Record<string, unknown>) }
    : {};
  for (const [k, v] of Object.entries(patch)) {
    if (isClearSentinel(v)) {
      delete base[k];
    } else if (v !== undefined) {
      base[k] = v;
    }
  }
  return Object.keys(base).length === 0 ? null : base;
}

/**
 * Pure merge function — no side effects, no I/O. Exported for unit testing.
 */
export function buildMergedOverrides(
  existingOverrides: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...existingOverrides };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'persona' || k === 'visual') {
      // Deep-merge sub-object: existing + new patch fields.
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const subMerged = mergeSubObject(existingOverrides[k], v as Record<string, unknown>);
        if (subMerged === null) {
          delete merged[k];
        } else {
          merged[k] = subMerged;
        }
      } else if (v === null) {
        delete merged[k];
      }
      continue;
    }
    if (isClearSentinel(v)) {
      delete merged[k];
    } else if (v !== undefined) {
      merged[k] = v;
    }
  }
  return merged;
}
