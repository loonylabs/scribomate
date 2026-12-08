/**
 * IllustrationDataProvider Types
 *
 * Type definitions for the mode-specific data abstraction layer.
 * Providers deliver unified access to Story Spark, Whiteboard, and Book Creator data.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import type { Locale } from '@/lib/ai/schemas/types';
import type { CharacterExtractionMode, IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { BookCreationMode } from '@/components/shared/ExportStudio/types';

/**
 * Story context for LLM extraction operations.
 * Unified structure used by character/moment extraction.
 */
export interface StoryContext {
  /** Story title */
  title: string;
  /** Story premise (2-3 sentences) */
  premise: string;
  /** Main character info (if available) */
  mainCharacter?: {
    name: string;
    description?: string;
    traits?: string[];
  };
  /** Supporting characters (Whiteboard) */
  supportingCharacters?: Array<{
    name: string;
    role: string;
  }>;
  /** Setting info (if available) */
  setting?: {
    name: string;
    description?: string;
    atmosphere?: string;
  };
  /** Story tone */
  tone?: string;
}

/**
 * Section content for character/moment extraction.
 */
export interface SectionContent {
  /** Section ID (for linking) */
  id: string;
  /** Section title */
  title: string;
  /** Section text content (from selectedDraft) */
  content: string;
}

/**
 * Raw section data as received from API.
 * Different modes may have content in different fields.
 */
export interface RawSectionData {
  id: string;
  name: string;
  /** Book Creator / Section Creator: draft content */
  selectedDraft?: {
    content?: string;
  };
  /** Story Spark: direct content */
  content?: string;
}

/**
 * Existing character entity from cnt_entities (Book Creator).
 * Used when characters already exist and don't need LLM extraction.
 */
export interface ExistingCharacterEntity {
  /** Entity ID from cnt_entities */
  id: string;
  /** Character name */
  name: string;
  /** Character description */
  description?: string;
  /** Character appearance (for visual extraction) */
  appearance?: string;
  /** Personality traits */
  traits?: string[];
}

/**
 * IllustrationDataProvider Interface
 *
 * Provides mode-specific data access for illustration workflows.
 * Each mode (Story Spark, Whiteboard, Book Creator) has its own implementation.
 */
export interface IllustrationDataProvider {
  /** Book creation mode */
  readonly mode: BookCreationMode;

  /** Book language for LLM operations */
  readonly bookLanguage: Locale;

  /**
   * Get story context for LLM extraction operations.
   * @throws Error if required data is missing
   */
  getStoryContext(): StoryContext;

  /**
   * Check if characters already exist (Book Creator: yes, others: no).
   */
  hasExistingCharacters(): boolean;

  /**
   * Load existing characters from entities (Book Creator only).
   * @returns Empty array for Story Spark/Whiteboard
   */
  getExistingCharacters(): Promise<ExistingCharacterEntity[]>;

  /**
   * Check if character extraction via LLM is needed.
   * @returns true for Story Spark/Whiteboard, false for Book Creator
   */
  needsCharacterExtraction(): boolean;

  /**
   * Get extraction mode for character extraction UseCase.
   * - Story Spark: 'protagonist-plus' (max 2 characters)
   * - Whiteboard/Book Creator: 'all-characters' (max 5 characters)
   */
  getCharacterExtractionMode(): CharacterExtractionMode;

  /**
   * Get sections prepared for extraction.
   * Story Spark limits to first 3 sections; others return all.
   */
  getSectionsForExtraction(sections: SectionContent[]): SectionContent[];

  /**
   * Get max number of sections for extraction.
   * @returns 3 for Story Spark, Infinity for others
   */
  getMaxSectionsForExtraction(): number;

  /**
   * Build premise string from available data.
   * Book Creator: Combines genre/plot/narrative descriptions.
   * Others: Returns concept.premise directly.
   */
  buildPremise(): string;

  /**
   * Get child personalization data (Story Spark only).
   * @returns undefined for Whiteboard/Book Creator
   */
  getPersonalization(): { childName?: string; childAge?: number } | undefined;

  /**
   * Transform existing characters to IllustrationCharacter format (Book Creator).
   * Story Spark/Whiteboard: Returns empty array (extraction needed).
   */
  transformToIllustrationCharacters(existing: ExistingCharacterEntity[]): IllustrationCharacter[];

  /**
   * Check if a section has content that can be used for illustration.
   * Different modes store content in different fields:
   * - Story Spark: section.content (generated chapters)
   * - Book Creator / Section Creator: section.selectedDraft?.content
   */
  sectionHasContent(section: RawSectionData): boolean;

  /**
   * Extract content from a section based on mode.
   * Returns empty string if no content available.
   */
  getSectionContent(section: RawSectionData): string;
}

/**
 * Book data structure expected by providers.
 * Minimal interface covering all modes.
 */
export interface ProviderBookData {
  /** Story Spark: concept data */
  concept?: {
    title: string;
    premise: string;
    mainCharacter?: {
      name: string;
      description: string;
      traits?: string[];
    };
    setting?: {
      name: string;
      description?: string;
      atmosphere?: string;
    };
    tone?: string;
  };

  /** Book metadata */
  book?: {
    creationMode?: 'mira' | 'whiteboard-story' | 'book-creator';

    /** Book title (Book Creator) */
    title?: string;

    /** World ID for entity lookup (Book Creator) */
    worldId?: string;

    /** Whiteboard story config */
    whiteboardStoryConfig?: {
      selectedLength?: string;
      sourceSessionId?: string;
      generatedAt?: string;
      concept?: {
        title: string;
        premise: string;
        mainCharacter?: {
          name: string;
          description: string;
          traits?: string[];
        };
        supportingCharacters?: Array<{
          name: string;
          role: string;
        }>;
        setting?: {
          name: string;
          description?: string;
          atmosphere?: string;
        };
        tone?: string;
      };
    };

    /** Book Creator: Selected genre */
    genre?: {
      name: string;
      description: string;
      coreElements?: string[];
    };

    /** Book Creator: Selected plot */
    plot?: {
      name: string;
      description: string;
      keyMoments?: string[];
    };

    /** Book Creator: Selected narrative */
    narrative?: {
      name: string;
      description: string;
      narrativeTechnique?: string;
      temporalStructure?: string;
      perspective?: string;
    };

    /** Book Creator: Selected setting */
    setting?: {
      name: string;
      description: string;
      location?: string;
      timePeriod?: string;
    };
  };
}

/**
 * Constructor params for providers.
 */
export interface ProviderConstructorParams {
  bookId: string;
  bookData: ProviderBookData;
  bookLanguage: Locale;
}
