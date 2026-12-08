/**
 * Music Registry — Adventure-Mode Background Music
 *
 * Single source of truth for mapping (adventure-genre, book-type) and
 * (minigame-skill-type, book-type) to streaming MP3s in the
 * `background-music` Supabase Storage bucket.
 *
 * Conventions:
 *   - Genre BGM:    background-music/adventures/music_{genre}_{age}.mp3
 *   - Mini-Game:    background-music/adventures/music_minigame_{skillType}_{age}.mp3
 *
 * Files live under the existing `background-music` bucket (migration
 * 20260207120000_create_background_music_bucket.sql, public read,
 * 50MB / file). Files are uploaded manually by an admin via service-role.
 */

import { BookType } from '@/shared/config/book-types.config';
import type { AdventureGenre } from '@/shared/types/adventure.types';

// ============================================================================
// Constants
// ============================================================================

/** Supabase Storage bucket name (existing — no migration needed). */
export const MUSIC_BUCKET = 'background-music';

/** Subdirectory inside MUSIC_BUCKET for adventure-mode tracks. */
export const ADVENTURE_MUSIC_PREFIX = 'adventures';

// ============================================================================
// Types
// ============================================================================

/**
 * Audio age-bucket. Coarser than `AdventureMaturity` — music is grouped by
 * book-type, not by the 4 maturity brackets.
 */
export type MusicAgeBucket = 'kids' | 'tweens' | 'adult';

/**
 * Music genres present in the audio catalog. Note: `friendship` is missing
 * from this list because it falls back to `comedy` via `genreToMusicGenreId`.
 */
export type MusicGenreId =
  | 'comedy'
  | 'comedy-snark'
  | 'mystery'
  | 'heroic-quest'
  | 'treasure-hunt';

/**
 * Mini-game skill-type. Mirrors `MiniGameMetadata.skillType` from
 * `src/lib/services/adventure/minigames/pool.ts` so consumers can pass
 * `MINIGAME_REGISTRY[kind].skillType` straight in.
 */
export type MusicSkillType = 'memory' | 'logic' | 'reflex' | 'wit' | 'reaction';

// ============================================================================
// Resolvers
// ============================================================================

/**
 * BookType → MusicAgeBucket. Unknown / null / undefined values fall back to
 * `adult` (defensive default — covers historical data without a bookType field
 * and future enum-extensions).
 */
export function bookTypeToAgeBucket(
  bookType: string | null | undefined,
): MusicAgeBucket {
  switch (bookType) {
    case BookType.ChildrensBook:
      return 'kids';
    case BookType.YoungAdult:
      return 'tweens';
    case BookType.Novel:
      return 'adult';
    default:
      return 'adult';
  }
}

/**
 * AdventureGenre → MusicGenreId. The 5 adventure genres with tracks pass
 * through; `friendship` aliases to `comedy` because no friendship tracks
 * are produced (slice-of-life vibe is closest to comedy's warmth).
 */
export function genreToMusicGenreId(genre: AdventureGenre): MusicGenreId {
  switch (genre) {
    case 'friendship':
      return 'comedy';
    case 'comedy':
    case 'comedy-snark':
    case 'mystery':
    case 'heroic-quest':
    case 'treasure-hunt':
      return genre;
    default: {
      // Exhaustiveness check — adds at compile-time if AdventureGenre ever
      // grows a new value without a mapping here.
      const exhaustive: never = genre;
      void exhaustive;
      return 'comedy';
    }
  }
}

// ============================================================================
// Path builders
// ============================================================================

/**
 * Storage path for a genre-BGM track. Returns the path inside MUSIC_BUCKET
 * (without the bucket name — combine via supabase.storage.from(MUSIC_BUCKET)).
 *
 *   genreMusicPath('comedy', 'kids')
 *   → 'adventures/music_comedy_kids.mp3'
 */
export function genreMusicPath(
  genre: AdventureGenre,
  age: MusicAgeBucket,
): string {
  const id = genreToMusicGenreId(genre);
  return `${ADVENTURE_MUSIC_PREFIX}/music_${id}_${age}.mp3`;
}

/**
 * Storage path for a mini-game track keyed by the player skill the game
 * exercises.
 *
 *   minigameMusicPath('logic', 'tweens')
 *   → 'adventures/music_minigame_logic_tweens.mp3'
 */
export function minigameMusicPath(
  skill: MusicSkillType,
  age: MusicAgeBucket,
): string {
  return `${ADVENTURE_MUSIC_PREFIX}/music_minigame_${skill}_${age}.mp3`;
}

// ============================================================================
// Catalog (for documentation / production checks)
// ============================================================================

export const ALL_MUSIC_AGE_BUCKETS: readonly MusicAgeBucket[] = [
  'kids',
  'tweens',
  'adult',
] as const;

export const ALL_MUSIC_GENRE_IDS: readonly MusicGenreId[] = [
  'comedy',
  'comedy-snark',
  'mystery',
  'heroic-quest',
  'treasure-hunt',
] as const;

export const ALL_MUSIC_SKILL_TYPES: readonly MusicSkillType[] = [
  'memory',
  'logic',
  'reflex',
  'wit',
  'reaction',
] as const;
