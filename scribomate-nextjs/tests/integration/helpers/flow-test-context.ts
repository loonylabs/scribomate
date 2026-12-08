/**
 * Flow Test Context Helper
 *
 * Manages accumulated book data across chained integration tests.
 * Simulates how a real user's book context grows step-by-step.
 *
 * Usage:
 * ```typescript
 * const flow = new FlowTestContext('de');
 *
 * // Step 1: Generate and select genre
 * const genreResult = await createGenreUseCase.execute(flow.buildRequest({
 *   prompt: 'Fantasy-Genre',
 * }));
 * flow.selectGenre(genreResult.genres[0]);
 *
 * // Step 2: Generate character WITH genre context
 * const charResult = await createCharacterUseCase.execute(flow.buildRequest({
 *   prompt: 'Erstelle einen Drachen',
 * }));
 * flow.selectCharacter(charResult.characters[0]);
 * ```
 */

import { LLMProvider } from '@loonylabs/llm-middleware';
import { TEST_MODEL, TEST_PROVIDER } from './live-llm-test-helper';

// Type definitions for book entities
export interface FlowGenre {
  name: string;
  description: string;
  coreElements?: string[];
}

export interface FlowCharacter {
  name: string;
  description: string;
  appearance?: string;
  strengths?: string[];
  weaknesses?: string[];
  selfImage?: string;
  specialty?: string;
}

export interface FlowSetting {
  name: string;
  description: string;
  location?: string;
  timePeriod?: string;
  atmosphere?: {
    mood?: string;
    sensoryDetails?: string[];
    thematicElements?: string[];
  };
}

export interface FlowAudience {
  ageRange?: string;
  interests?: string[];
  readingLevel?: string;
}

export interface FlowPlot {
  premise?: string;
  conflict?: string;
  resolution?: string;
  plotPoints?: string[];
}

export interface FlowNarrative {
  perspective?: string;
  tone?: string;
  style?: string;
}

export interface FlowSection {
  name: string;
  description: string;
}

export interface FlowBookData {
  book: {
    bookType?: string;
    genre?: FlowGenre;
    setting?: FlowSetting;
    audience?: FlowAudience;
    plot?: FlowPlot;
    narrative?: FlowNarrative;
    characters?: FlowCharacter[];
    sections?: FlowSection[];
  };
}

/**
 * Manages accumulated context for flow integration tests.
 * Each "select" method simulates a user choosing an AI-generated option.
 */
export class FlowTestContext {
  private bookData: FlowBookData;
  private readonly locale: 'de' | 'en';

  constructor(locale: 'de' | 'en' = 'de', bookType: string = 'Kinderbuch') {
    this.locale = locale;
    this.bookData = {
      book: {
        bookType,
      },
    };
  }

  /**
   * Build a request with current accumulated context.
   * Adds model/provider to bypass Supabase lookup.
   */
  buildRequest<T extends Record<string, unknown>>(
    request: T
  ): T & {
    model: string;
    provider: LLMProvider;
    bookLanguage: 'de' | 'en';
    scribomateBookData: FlowBookData;
  } {
    return {
      ...request,
      model: TEST_MODEL,
      provider: TEST_PROVIDER,
      bookLanguage: this.locale,
      scribomateBookData: this.getBookData(),
    };
  }

  /**
   * Get a deep copy of current book data.
   */
  getBookData(): FlowBookData {
    return structuredClone(this.bookData);
  }

  /**
   * Get current locale.
   */
  getLocale(): 'de' | 'en' {
    return this.locale;
  }

  // ============================================================================
  // SELECTION METHODS - Simulate user choosing generated options
  // ============================================================================

  selectGenre(genre: FlowGenre): void {
    this.bookData.book.genre = genre;
  }

  selectCharacter(character: FlowCharacter): void {
    if (!this.bookData.book.characters) {
      this.bookData.book.characters = [];
    }
    this.bookData.book.characters.push(character);
  }

  selectSetting(setting: FlowSetting): void {
    this.bookData.book.setting = setting;
  }

  selectAudience(audience: FlowAudience): void {
    this.bookData.book.audience = audience;
  }

  selectPlot(plot: FlowPlot): void {
    this.bookData.book.plot = plot;
  }

  selectNarrative(narrative: FlowNarrative): void {
    this.bookData.book.narrative = narrative;
  }

  selectSection(section: FlowSection): void {
    if (!this.bookData.book.sections) {
      this.bookData.book.sections = [];
    }
    this.bookData.book.sections.push(section);
  }

  // ============================================================================
  // UTILITY METHODS
  // ============================================================================

  /**
   * Check if a specific entity type has been selected.
   */
  has(entityType: 'genre' | 'setting' | 'audience' | 'plot' | 'narrative' | 'characters' | 'sections'): boolean {
    const value = this.bookData.book[entityType];
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    return value !== undefined;
  }

  /**
   * Get count of selected entities for array types.
   */
  count(entityType: 'characters' | 'sections'): number {
    const value = this.bookData.book[entityType];
    return Array.isArray(value) ? value.length : 0;
  }

  /**
   * Reset all accumulated data.
   */
  reset(bookType: string = 'Kinderbuch'): void {
    this.bookData = {
      book: {
        bookType,
      },
    };
  }

  /**
   * Log current context state for debugging.
   */
  logState(): void {
    console.log('\n📚 Flow Test Context State:');
    console.log(`   BookType: ${this.bookData.book.bookType}`);
    console.log(`   Genre: ${this.bookData.book.genre?.name || '(none)'}`);
    console.log(`   Setting: ${this.bookData.book.setting?.name || '(none)'}`);
    console.log(`   Audience: ${this.bookData.book.audience?.ageRange || '(none)'}`);
    console.log(`   Plot: ${this.bookData.book.plot?.premise ? 'defined' : '(none)'}`);
    console.log(`   Narrative: ${this.bookData.book.narrative?.perspective || '(none)'}`);
    console.log(`   Characters: ${this.count('characters')}`);
    console.log(`   Sections: ${this.count('sections')}`);
  }
}

/**
 * Create a fresh flow context for testing.
 */
export function createFlowContext(
  locale: 'de' | 'en' = 'de',
  bookType: string = 'Kinderbuch'
): FlowTestContext {
  return new FlowTestContext(locale, bookType);
}
