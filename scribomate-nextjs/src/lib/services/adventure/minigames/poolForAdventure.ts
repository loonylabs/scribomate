/**
 * Adventure-aware pool helper
 *
 * Wraps getAvailablePool() with adventure-domain inputs (AdventureGenre +
 * AdventureEligibleAgeGroup) so the build-LLM use-cases can hand the
 * pool to the prompt builder without repeating the age-group → min-age
 * mapping. Single source of truth for "which mini-games are available
 * for THIS adventure".
 */

import { getAvailablePool } from './pool';
import type { MiniGameMetadata } from './pool';
import type {
  AdventureGenre,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';

/**
 * Map the adventure's eligible age-group to its minimum-player-age.
 * Used as the upper bound when filtering games by their `ageMin`
 * metadata field. Conservative: a '7-8' adventure must only show games
 * playable at 7, etc.
 */
function ageGroupToTargetAge(group: AdventureEligibleAgeGroup): number {
  switch (group) {
    case '7-8':
      return 7;
    case '9-11':
      return 9;
    case '12-13':
      return 12;
    case '14+':
      return 14;
  }
}

export function getAvailablePoolForAdventure(
  adventureGenre: AdventureGenre,
  targetAgeGroup: AdventureEligibleAgeGroup,
  combatOnly?: boolean,
): MiniGameMetadata[] {
  return getAvailablePool({
    genre: adventureGenre,
    targetAge: ageGroupToTargetAge(targetAgeGroup),
    combatOnly,
  });
}
