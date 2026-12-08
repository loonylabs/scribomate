/**
 * Character Colors Configuration
 *
 * Provides consistent color assignments for characters across the illustration workflow.
 * Colors are assigned by index for predictable visual identification.
 *
 * Used in:
 * - Character badges in moment grids (ChapterDetail, SectionMomentRow)
 * - Character cards in CharacterIllustrationList
 */

export interface CharacterColorConfig {
  /** Background color class (with opacity) */
  bg: string;
  /** Text color class (with dark mode variant) */
  text: string;
}

/**
 * Color palette for characters.
 * Index 0 is typically the protagonist.
 * Colors cycle if more characters than colors.
 */
export const CHARACTER_COLORS: CharacterColorConfig[] = [
  { bg: 'bg-violet-500/15', text: 'text-violet-600 dark:text-violet-400' }, // 0: Protagonist
  { bg: 'bg-blue-500/15', text: 'text-blue-600 dark:text-blue-400' }, // 1
  { bg: 'bg-emerald-500/15', text: 'text-emerald-600 dark:text-emerald-400' }, // 2
  { bg: 'bg-amber-500/15', text: 'text-amber-600 dark:text-amber-400' }, // 3
  { bg: 'bg-rose-500/15', text: 'text-rose-600 dark:text-rose-400' }, // 4
];

/**
 * Get color config for a character by index.
 * Cycles through colors if index exceeds palette size.
 */
export function getCharacterColor(index: number): CharacterColorConfig {
  return CHARACTER_COLORS[index % CHARACTER_COLORS.length];
}

/**
 * Get color config for a character by ID from a character array.
 * Returns the color based on the character's position in the array.
 */
export function getCharacterColorById(
  characterId: string,
  characters: Array<{ id: string }>
): CharacterColorConfig {
  const index = characters.findIndex((c) => c.id === characterId);
  return getCharacterColor(index >= 0 ? index : 0);
}
