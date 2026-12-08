/**
 * SFX Registry
 *
 * Semantic-key → Supabase Storage bucket path. Single source of truth
 * for what an LLM-emitted `{ type: 'sfx', key: '...' }` event maps to
 * in the `sound-effects` bucket.
 *
 * Files live under the existing `sound-effects` bucket (created by
 * migration 20260206130000_create_sound_effects_bucket.sql, public read
 * for authenticated users). Adventure-specific files are organized in
 * the `adventures/` subdirectory.
 *
 * NOTE: Files must be uploaded manually by an admin / via service-role.
 * Until they are present, useAdventureSfx degrades to a no-op (no
 * crashes).
 */

import type { SfxKey } from '@/shared/types/adventure.types';

/** Subdirectory inside the sound-effects bucket. */
export const ADVENTURE_SFX_PREFIX = 'adventures';

/** Map from semantic key → file name (relative to ADVENTURE_SFX_PREFIX). */
export const SFX_FILES: Record<SfxKey, string> = {
  dice: 'dice_roll.mp3',
  success: 'success.mp3',
  failure: 'failure.mp3',
  combat_hit: 'combat_hit.mp3',
  item_pickup: 'item_pickup.mp3',
  door_open: 'door_open.mp3',
  footsteps: 'footsteps.mp3',
  magic: 'magic.mp3',
  ambient_forest: 'ambient_forest.mp3',
  ambient_cave: 'ambient_cave.mp3',
  // Mini-Game feedback (Phase 0 stubs — files uploaded in Phase 6 Polish.
  // useAdventureSfx logs once + no-op if missing, so absence is non-fatal).
  minigame_win: 'minigame_win.mp3',
  minigame_fail: 'minigame_fail.mp3',
  minigame_partial: 'minigame_partial.mp3',
  minigame_tap: 'minigame_tap.mp3',
  minigame_correct: 'minigame_correct.mp3',
  minigame_wrong: 'minigame_wrong.mp3',
};

export const ALL_SFX_KEYS: SfxKey[] = Object.keys(SFX_FILES) as SfxKey[];

/** Build the storage path within the bucket for a semantic key. */
export function sfxPath(key: SfxKey): string {
  return `${ADVENTURE_SFX_PREFIX}/${SFX_FILES[key]}`;
}
