/**
 * Mira Cards Age Mapping + Cost Estimation
 *
 * Pure, client-safe helpers. No Supabase, no logger imports — so this file
 * can be imported from React components without dragging server-only deps
 * into the client bundle.
 *
 * Forked from the former Story Spark age mapping to keep Mira fully
 * self-contained (Story Spark has since been removed).
 */

/** Mira Cards age-group bucket (subset of the global targetAgeGroup union). */
export type MiraCardsAgeGroup = '2-3' | '4-6' | '7-8' | '9-11' | '12-13';

/** Map a numeric child age (2–13) to the targetAgeGroup buckets the pipeline understands. */
export function ageToTargetGroup(age: number): MiraCardsAgeGroup {
  if (age <= 3) return '2-3';
  if (age <= 6) return '4-6';
  if (age <= 8) return '7-8';
  if (age <= 11) return '9-11';
  return '12-13';
}

/**
 * Mira Cards default section count per age group. Mira has no UI to configure
 * sectionCount manually, so the value is derived from the child's age —
 * shorter books for the younger end, longer ones for older readers.
 */
const MIRA_CARDS_SECTION_COUNT_BY_AGE: Record<MiraCardsAgeGroup, number> = {
  '2-3': 3,
  '4-6': 4,
  '7-8': 5,
  '9-11': 6,
  '12-13': 7,
};

export function sectionCountForAgeGroup(group: MiraCardsAgeGroup): number {
  return MIRA_CARDS_SECTION_COUNT_BY_AGE[group];
}

/**
 * Rough per-section credit cost used to surface a realistic pre-click
 * estimate to the user. Identical calibration to Story Spark since Mira uses
 * the same Whiteboard pipeline with the same spark-lite profile.
 * Last calibration: 2026-05-24 (concept_p75 ~800, section_p75 ~450).
 */
export const MIRA_CREDITS_PER_SECTION = 1000;

/**
 * Realistic pre-click credit estimate for a Mira Cards run, given the child's
 * age. Used by the "Erzählen ›" ("tell ›") button cost-hint in tonight + builder pages.
 */
export function estimateMiraCredits(childAge: number): number {
  const group = ageToTargetGroup(childAge);
  return sectionCountForAgeGroup(group) * MIRA_CREDITS_PER_SECTION;
}
