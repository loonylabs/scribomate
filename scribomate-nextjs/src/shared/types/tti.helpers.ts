/**
 * TTI Helper Functions & Classes
 *
 * Runtime utilities and error class for TTI operations.
 * Separated from tti.types.ts so that IllustrationData type changes
 * do not trigger test cascades (pure type changes → 0 tests via vitest --changed).
 *
 * @see tti.types.ts for IllustrationData and core type definitions
 */

import type { IllustrationData } from './tti.types';
import type { IllustrationCharacter } from './tti.character.types';
import type { TTIErrorCode } from './tti.types';

/**
 * Get the primary character (protagonist) from the characters array.
 */
export function getPrimaryCharacter(
  illustration: IllustrationData | undefined
): IllustrationCharacter | null {
  if (!illustration?.characters?.length) return null;
  return illustration.characters[0];
}

/**
 * Check if illustration data has any characters.
 */
export function hasCharacters(illustration: IllustrationData | undefined): boolean {
  return !!(illustration?.characters && illustration.characters.length > 0);
}

/**
 * TTI-specific error class
 */
export class TTIOperationError extends Error {
  constructor(
    message: string,
    public readonly code: TTIErrorCode,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'TTIOperationError';
  }
}
