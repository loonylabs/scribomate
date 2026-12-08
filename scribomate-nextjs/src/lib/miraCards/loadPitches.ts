/**
 * Mira Cards — Pitch definitions loader (static, build-time)
 *
 * Source of truth for Tonight-mode pitches. Each pitch declares a `requires`
 * mapping to 3 card IDs (hero, setting, conflict). A pitch is "playable" when
 * the user owns all 3 required cards. UI surfaces lock-state inline.
 */

import pitchesData from '@/lib/data/mira-cards/pitches.json';

export interface PitchI18n {
  title: string;
  blurb: string;
}

export interface PitchRequires {
  hero: string;
  setting: string;
  conflict: string;
}

export interface Pitch {
  id: string;
  ageRange: { min: number; max: number };
  durationMin: number;
  tone: string;
  mood: string;
  requires: PitchRequires;
  i18n: Record<'de' | 'en', PitchI18n>;
}

const PITCHES = pitchesData.pitches as Pitch[];

/** All pitches in definition order. */
export function getAllPitches(): Pitch[] {
  return PITCHES;
}

/** Lookup by ID. Returns null if not found. */
export function getPitchById(id: string): Pitch | null {
  return PITCHES.find((p) => p.id === id) ?? null;
}

/**
 * Filter pitches that include the selected age in their range.
 * Use this before showing pitches in Tonight so age-inappropriate pitches
 * are excluded from the pool.
 */
export function getPitchesForAge(age: number): Pitch[] {
  return PITCHES.filter((p) => age >= p.ageRange.min && age <= p.ageRange.max);
}

/**
 * Returns true iff user owns all 3 required cards for this pitch.
 */
export function isPlayablePitch(pitch: Pitch, ownedCardIds: string[]): boolean {
  const owned = new Set(ownedCardIds);
  return (
    owned.has(pitch.requires.hero) &&
    owned.has(pitch.requires.setting) &&
    owned.has(pitch.requires.conflict)
  );
}

/**
 * Returns the list of required card IDs the user is missing for this pitch.
 * Empty array means pitch is fully playable.
 */
export function getMissingCardsForPitch(pitch: Pitch, ownedCardIds: string[]): string[] {
  const owned = new Set(ownedCardIds);
  const missing: string[] = [];
  if (!owned.has(pitch.requires.hero)) missing.push(pitch.requires.hero);
  if (!owned.has(pitch.requires.setting)) missing.push(pitch.requires.setting);
  if (!owned.has(pitch.requires.conflict)) missing.push(pitch.requires.conflict);
  return missing;
}
