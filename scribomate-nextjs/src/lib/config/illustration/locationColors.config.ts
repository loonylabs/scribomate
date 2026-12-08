/**
 * Location Colors Configuration
 *
 * Provides consistent color assignments for scene locations across the illustration workflow.
 * Colors are assigned by index for predictable visual identification so that moments sharing
 * the same location get the same color, while different locations get different colors.
 */

export interface LocationColorConfig {
  /** Background color class (with opacity) */
  bg: string;
  /** Text color class (with dark mode variant) */
  text: string;
}

/**
 * Color palette for locations. Chosen to be visually distinct from the character palette
 * (violet/blue/emerald/amber/rose) while still readable in light and dark mode.
 */
export const LOCATION_COLORS: LocationColorConfig[] = [
  { bg: 'bg-cyan-500/15', text: 'text-cyan-600 dark:text-cyan-400' },
  { bg: 'bg-teal-500/15', text: 'text-teal-600 dark:text-teal-400' },
  { bg: 'bg-sky-500/15', text: 'text-sky-600 dark:text-sky-400' },
  { bg: 'bg-indigo-500/15', text: 'text-indigo-600 dark:text-indigo-400' },
  { bg: 'bg-fuchsia-500/15', text: 'text-fuchsia-600 dark:text-fuchsia-400' },
  { bg: 'bg-pink-500/15', text: 'text-pink-600 dark:text-pink-400' },
  { bg: 'bg-lime-500/15', text: 'text-lime-600 dark:text-lime-400' },
  { bg: 'bg-orange-500/15', text: 'text-orange-600 dark:text-orange-400' },
];

export function getLocationColor(index: number): LocationColorConfig {
  return LOCATION_COLORS[index % LOCATION_COLORS.length];
}

/**
 * Get color config for a location by ID from a locations array.
 * Returns the color based on the location's position in the array, so the same ID
 * always maps to the same color within a given book.
 */
export function getLocationColorById(
  locationId: string | undefined,
  locations: Array<{ id: string }> | undefined
): LocationColorConfig {
  if (!locationId || !locations || locations.length === 0) {
    return getLocationColor(0);
  }
  const index = locations.findIndex((l) => l.id === locationId);
  return getLocationColor(index >= 0 ? index : 0);
}
