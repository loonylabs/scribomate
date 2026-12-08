/**
 * musicRegistry — deterministic mapping tests.
 *
 * Covers:
 *   - bookTypeToAgeBucket: every BookType + fallback for unknown/null
 *   - genreToMusicGenreId: friendship → comedy alias, others pass-through
 *   - Path builders produce expected file paths
 */
import { describe, it, expect } from 'vitest';
import { BookType } from '@/shared/config/book-types.config';
import {
  ADVENTURE_MUSIC_PREFIX,
  ALL_MUSIC_AGE_BUCKETS,
  ALL_MUSIC_GENRE_IDS,
  ALL_MUSIC_SKILL_TYPES,
  MUSIC_BUCKET,
  bookTypeToAgeBucket,
  genreToMusicGenreId,
  genreMusicPath,
  minigameMusicPath,
} from '@/lib/services/adventure/musicRegistry';
import type { AdventureGenre } from '@/shared/types/adventure.types';

describe('bookTypeToAgeBucket', () => {
  it('maps ChildrensBook → kids', () => {
    expect(bookTypeToAgeBucket(BookType.ChildrensBook)).toBe('kids');
  });

  it('maps YoungAdult → tweens', () => {
    expect(bookTypeToAgeBucket(BookType.YoungAdult)).toBe('tweens');
  });

  it('maps Novel → adult', () => {
    expect(bookTypeToAgeBucket(BookType.Novel)).toBe('adult');
  });

  it('defaults to adult for null/undefined/unknown strings', () => {
    expect(bookTypeToAgeBucket(null)).toBe('adult');
    expect(bookTypeToAgeBucket(undefined)).toBe('adult');
    expect(bookTypeToAgeBucket('not_a_book_type')).toBe('adult');
    expect(bookTypeToAgeBucket('')).toBe('adult');
  });
});

describe('genreToMusicGenreId', () => {
  it('aliases friendship → comedy', () => {
    expect(genreToMusicGenreId('friendship')).toBe('comedy');
  });

  it.each([
    ['comedy'],
    ['comedy-snark'],
    ['mystery'],
    ['heroic-quest'],
    ['treasure-hunt'],
  ] as const)('passes through %s', (genre) => {
    expect(genreToMusicGenreId(genre as AdventureGenre)).toBe(genre);
  });
});

describe('genreMusicPath', () => {
  it('builds the expected genre track path', () => {
    expect(genreMusicPath('comedy', 'kids')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_comedy_kids.mp3`,
    );
    expect(genreMusicPath('mystery', 'tweens')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_mystery_tweens.mp3`,
    );
    expect(genreMusicPath('heroic-quest', 'adult')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_heroic-quest_adult.mp3`,
    );
  });

  it('maps friendship to the comedy track', () => {
    expect(genreMusicPath('friendship', 'kids')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_comedy_kids.mp3`,
    );
    expect(genreMusicPath('friendship', 'adult')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_comedy_adult.mp3`,
    );
  });

  it('covers all genre × age combinations without throwing', () => {
    const genres: AdventureGenre[] = [
      'comedy',
      'comedy-snark',
      'mystery',
      'heroic-quest',
      'treasure-hunt',
      'friendship',
    ];
    for (const g of genres) {
      for (const age of ALL_MUSIC_AGE_BUCKETS) {
        expect(genreMusicPath(g, age)).toMatch(
          new RegExp(`^${ADVENTURE_MUSIC_PREFIX}/music_[a-z-]+_${age}\\.mp3$`),
        );
      }
    }
  });
});

describe('minigameMusicPath', () => {
  it('builds the expected minigame track path', () => {
    expect(minigameMusicPath('logic', 'tweens')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_minigame_logic_tweens.mp3`,
    );
    expect(minigameMusicPath('memory', 'kids')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_minigame_memory_kids.mp3`,
    );
    expect(minigameMusicPath('wit', 'adult')).toBe(
      `${ADVENTURE_MUSIC_PREFIX}/music_minigame_wit_adult.mp3`,
    );
  });

  it('covers all skill × age combinations', () => {
    for (const skill of ALL_MUSIC_SKILL_TYPES) {
      for (const age of ALL_MUSIC_AGE_BUCKETS) {
        expect(minigameMusicPath(skill, age)).toBe(
          `${ADVENTURE_MUSIC_PREFIX}/music_minigame_${skill}_${age}.mp3`,
        );
      }
    }
  });
});

describe('constants', () => {
  it('declares the expected bucket name', () => {
    expect(MUSIC_BUCKET).toBe('background-music');
    expect(ADVENTURE_MUSIC_PREFIX).toBe('adventures');
  });

  it('catalog arrays have the documented sizes', () => {
    expect(ALL_MUSIC_AGE_BUCKETS).toHaveLength(3);
    expect(ALL_MUSIC_GENRE_IDS).toHaveLength(5); // friendship not separate
    expect(ALL_MUSIC_SKILL_TYPES).toHaveLength(5);
  });
});
