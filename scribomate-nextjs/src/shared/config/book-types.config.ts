/**
 * Canonical book type definitions for the entire application.
 * Single source of truth for valid book types.
 * Uses English keys (snake_case) for internationalization.
 *
 * Uses const object pattern (not enum) for better compatibility
 * with string literals throughout the codebase.
 */
export const BookType = {
  ChildrensBook: 'childrens_book',
  YoungAdult: 'young_adult',
  Novel: 'novel',
} as const;

/** Union type of all valid book type values */
export type BookType = (typeof BookType)[keyof typeof BookType];

export const VALID_BOOK_TYPES = Object.values(BookType) as BookType[];

export const isValidBookType = (type: string): type is BookType =>
  VALID_BOOK_TYPES.includes(type as BookType);

/**
 * Book type metadata for prompt generation
 */
export interface BookTypeMetadata {
  targetAgeRange: string;
  languageComplexity: 'simple' | 'accessible' | 'varied' | 'sophisticated';
  maxSentenceLength: number | null;
  themes: string[];
  avoidThemes: string[];
  tone: string;
  structureGuidance: string;
}

export const BOOK_TYPE_METADATA: Record<BookType, BookTypeMetadata> = {
  [BookType.ChildrensBook]: {
    targetAgeRange: '3-13',
    languageComplexity: 'simple',
    maxSentenceLength: 15,
    themes: ['friendship', 'learning', 'adventure', 'family'],
    avoidThemes: ['violence', 'death', 'romance', 'complex moral dilemmas'],
    tone: 'warm, encouraging, playful',
    structureGuidance: 'Short chapters, clear plot arc, happy or hopeful ending'
  },
  [BookType.YoungAdult]: {
    targetAgeRange: '12-18',
    languageComplexity: 'accessible',
    maxSentenceLength: 25,
    themes: ['identity', 'first love', 'friendship', 'self-discovery', 'rebellion'],
    avoidThemes: ['explicit content', 'gratuitous violence'],
    tone: 'emotional, authentic, fast-paced',
    structureGuidance: 'Relatable protagonist, emotional stakes, coming-of-age arc'
  },
  [BookType.Novel]: {
    targetAgeRange: '18+',
    languageComplexity: 'sophisticated',
    maxSentenceLength: null,
    themes: ['any'],
    avoidThemes: [],
    tone: 'literary, nuanced, character-driven',
    structureGuidance: 'Complex plot, multiple subplots, character development arcs'
  }
};
