/**
 * Mira Cards — reactive FAQ data model
 *
 * Judy offers page-specific, click-to-open FAQ entries on the three Mira Cards
 * pages (Hub, Tonight, Builder). This is a purely DECLARATIVE data structure —
 * NOT a set of JudyRules. The Judy rule engine is condition/trigger-based
 * auto-triggering; FAQ entries are reactive (only shown when the user opens the
 * drawer), so modelling them as rules would misuse the engine.
 *
 * Each FAQ item is one of three shapes (derived from field presence):
 *  - only `answerKey`            → plain text answer
 *  - only `beaconTarget`         → fires a beacon directly ("Show me")
 *  - both                        → text answer WITH a "Zeig mir ›" button
 *
 * No React imports — pure data + pure functions, so it stays trivially testable.
 */

import type { BeaconIntensity } from '../beacon/beaconTypes';

// ============================================================================
// Scope (which Mira page the FAQ belongs to)
// ============================================================================

export type MiraFaqScope = 'mira-hub' | 'mira-tonight' | 'mira-builder';

/**
 * Derive the FAQ scope from a pathname. Returns undefined for Mira sub-pages
 * without FAQ (deck/pack/sandbox) and all non-Mira routes.
 *
 * Order matters: the specific sub-routes must be checked BEFORE the Hub base
 * path, and the Hub matches ONLY the exact path (otherwise deck/pack/sandbox
 * would all resolve to the Hub). `usePathname()` returns the path without the
 * query string, so the exact `=== '/mira-cards'` check is safe.
 */
export function getMiraFaqScope(pathname: string): MiraFaqScope | undefined {
  if (pathname.startsWith('/mira-cards/tonight')) return 'mira-tonight';
  if (pathname.startsWith('/mira-cards/builder')) return 'mira-builder';
  if (pathname === '/mira-cards') return 'mira-hub';
  return undefined;
}

// ============================================================================
// data-tour targets — single source of truth
// ============================================================================

/**
 * Every beacon target lives here. Both the JSX `data-tour="..."` attributes and
 * the FAQ items below reference these values, and the integrity test asserts
 * that every `beaconTarget` is one of them — so a typo cannot silently produce a
 * dead beacon.
 */
export const MIRA_DATA_TOUR_TARGETS = {
  // Hub
  collectionView: 'mira-collection-view',
  storyModes: 'mira-story-modes',
  dustCounter: 'mira-dust-counter',
  packIcon: 'mira-package-icon',
  // Tonight
  shufflePitches: 'mira-shuffle-pitches',
  lockPills: 'mira-lock-pills',
  // Builder
  builderSlots: 'mira-builder-slots',
  rollAll: 'mira-roll-all',
  optionalSlots: 'mira-optional-slots',
} as const;

export type MiraDataTourTarget =
  (typeof MIRA_DATA_TOUR_TARGETS)[keyof typeof MIRA_DATA_TOUR_TARGETS];

/** All target values as a flat array — convenience for the integrity test. */
export const MIRA_DATA_TOUR_TARGET_VALUES: readonly string[] =
  Object.values(MIRA_DATA_TOUR_TARGETS);

/** Build the CSS selector for a beacon target. */
export function miraBeaconSelector(target: string): string {
  return `[data-tour="${target}"]`;
}

// ============================================================================
// FAQ item model
// ============================================================================

export interface MiraFaqItem {
  /** Stable id — also the i18n sub-key under miraCards.judyFaq.items.<id>. */
  id: string;
  /** i18n key of the question label shown in the list. */
  questionKey: string;
  /** i18n key of the text answer. Absent → beacon-only item. */
  answerKey?: string;
  /** data-tour value to point a beacon at. Absent → text-only item. */
  beaconTarget?: string;
  /** Beacon animation intensity (default 'soft'). */
  beaconIntensity?: BeaconIntensity;
}

/**
 * Internal factory: derives the i18n keys from `id` (DRY) and only attaches the
 * fields that are present, so the three item shapes stay readable below.
 */
function faqItem(
  id: string,
  opts: {
    answer?: boolean;
    beaconTarget?: string;
    beaconIntensity?: BeaconIntensity;
  } = {},
): MiraFaqItem {
  return {
    id,
    questionKey: `miraCards.judyFaq.items.${id}.question`,
    ...(opts.answer ? { answerKey: `miraCards.judyFaq.items.${id}.answer` } : {}),
    ...(opts.beaconTarget ? { beaconTarget: opts.beaconTarget } : {}),
    ...(opts.beaconIntensity ? { beaconIntensity: opts.beaconIntensity } : {}),
  };
}

const T = MIRA_DATA_TOUR_TARGETS;

/**
 * Per-page FAQ catalogue. Items whose beacon target is only CONDITIONALLY in the
 * DOM (lock-pills exist only for a locked pitch; the empty slot only while
 * unfilled; the shuffle button only once pitches loaded) ALWAYS carry an
 * `answerKey` too — so the text answer still informs the user when the beacon
 * would be a no-op.
 */
export const MIRA_FAQ: Record<MiraFaqScope, MiraFaqItem[]> = {
  'mira-hub': [
    faqItem('whereCards', { beaconTarget: T.collectionView, beaconIntensity: 'strong' }),
    faqItem('howStory', { beaconTarget: T.storyModes, beaconIntensity: 'strong' }),
    faqItem('tonightVsBuilder', { answer: true }),
    faqItem('whatDust', { answer: true, beaconTarget: T.dustCounter, beaconIntensity: 'soft' }),
    faqItem('whenNewCards', { answer: true, beaconTarget: T.packIcon, beaconIntensity: 'soft' }),
  ],
  'mira-tonight': [
    faqItem('whyLocked', { answer: true, beaconTarget: T.lockPills, beaconIntensity: 'strong' }),
    faqItem('howUnlock', { answer: true }),
    faqItem('reshuffle', { answer: true, beaconTarget: T.shufflePitches, beaconIntensity: 'strong' }),
    faqItem('freetext', { answer: true }),
  ],
  'mira-builder': [
    faqItem('slotsMeaning', { answer: true }),
    faqItem('whyCantTell', { answer: true, beaconTarget: T.builderSlots, beaconIntensity: 'strong' }),
    faqItem('rollAll', { beaconTarget: T.rollAll, beaconIntensity: 'strong' }),
    faqItem('optionalSlots', { answer: true, beaconTarget: T.optionalSlots, beaconIntensity: 'soft' }),
  ],
};

export function getMiraFaq(scope: MiraFaqScope): MiraFaqItem[] {
  return MIRA_FAQ[scope] ?? [];
}

// ============================================================================
// "Help dot seen" persistence keys
// ============================================================================

/**
 * The red help-dot is tracked per page via the existing Judy rule cache
 * (judyService getAllCacheEntries / incrementCacheEntry) under these
 * string keys — no DB migration needed.
 */
export const MIRA_FAQ_SEEN_KEY_PREFIX = 'mira-faq-seen:';

export function miraFaqSeenKey(scope: MiraFaqScope): string {
  return `${MIRA_FAQ_SEEN_KEY_PREFIX}${scope}`;
}

/**
 * Pure derivation of the help-dot visibility. Kept React-free so it is unit
 * testable in isolation.
 *
 * - `scope` undefined (not a Mira FAQ page) → no dot
 * - no FAQ items for the scope → no dot
 * - `seenScopes` null (cache not loaded yet) → no dot (prevents a flash)
 * - otherwise: dot when this scope's seen-key is NOT yet recorded
 */
export function deriveShowHelpDot(
  scope: MiraFaqScope | undefined,
  items: MiraFaqItem[],
  seenScopes: Set<string> | null,
): boolean {
  if (!scope) return false;
  if (items.length === 0) return false;
  if (seenScopes === null) return false;
  return !seenScopes.has(miraFaqSeenKey(scope));
}
