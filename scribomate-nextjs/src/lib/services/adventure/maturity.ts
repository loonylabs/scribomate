/**
 * Adventure-Mode maturity derivation — single source of truth.
 *
 * Why a separate helper: Adventure-Mode used to be ChildrensBook-only because
 * the age-gate read `book_data.book.targetAgeGroup` directly, and that field
 * is only set for `BookType.ChildrensBook`. This helper extends gating to all
 * BookTypes by mapping non-ChildrensBook books to the pauschal '14+' bracket.
 *
 * Contract:
 *   - ChildrensBook + targetAgeGroup ∈ {'7-8', '9-11', '12-13'} → that value
 *   - ChildrensBook + targetAgeGroup ∈ {'2-3', '4-6'} → null (not eligible)
 *   - ChildrensBook + no targetAgeGroup → null (incomplete book)
 *   - YoungAdult / Novel → '14+'
 *   - Missing bookType → treated as ChildrensBook (legacy fallback before the
 *     bookType field existed). Books without bookType use the targetAgeGroup
 *     pathway as before.
 *
 * Used by:
 *   - `loadAdventureContextBundle()` in `contextBundle.ts` — drives backend
 *     pipeline + LLM prompts
 *   - `useAdventureExport()` hook — drives the AdventureCard's enabled/disabled
 *     state and the AdventureDetail age-gate banner
 */

import { BookType } from '@/shared/config/book-types.config';
import {
  isAdventureEligibleAgeGroup,
  type AdventureMaturity,
} from '@/shared/types/adventure.types';

export interface BookMaturityInput {
  bookType?: string | null;
  targetAgeGroup?: string | null;
}

export function deriveAdventureMaturity(
  book: BookMaturityInput,
): AdventureMaturity | null {
  // ChildrensBook (or legacy book without bookType): age-group passthrough.
  if (!book.bookType || book.bookType === BookType.ChildrensBook) {
    return isAdventureEligibleAgeGroup(book.targetAgeGroup)
      ? book.targetAgeGroup
      : null;
  }
  // Every other BookType (YoungAdult, Novel) → pauschal '14+'.
  return '14+';
}
