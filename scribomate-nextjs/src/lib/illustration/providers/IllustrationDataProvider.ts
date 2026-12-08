/**
 * IllustrationDataProvider Abstract Base Class
 *
 * Provides common functionality shared across all providers.
 * Mode-specific logic is implemented in concrete subclasses.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import type { Locale } from '@/lib/ai/schemas/types';
import type { CharacterExtractionMode, IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { BookCreationMode } from '@/components/shared/ExportStudio/types';
import type {
  IllustrationDataProvider as IIllustrationDataProvider,
  StoryContext,
  SectionContent,
  ExistingCharacterEntity,
  ProviderBookData,
  ProviderConstructorParams,
  RawSectionData,
} from './types';

/**
 * Abstract base class for IllustrationDataProvider implementations.
 *
 * Subclasses must implement mode-specific methods:
 * - getStoryContext()
 * - buildPremise()
 */
export abstract class BaseIllustrationDataProvider implements IIllustrationDataProvider {
  protected readonly bookId: string;
  protected readonly bookData: ProviderBookData;
  readonly bookLanguage: Locale;

  constructor({ bookId, bookData, bookLanguage }: ProviderConstructorParams) {
    this.bookId = bookId;
    this.bookData = bookData;
    this.bookLanguage = bookLanguage;
  }

  /**
   * Book creation mode - must be implemented by subclass.
   */
  abstract readonly mode: BookCreationMode;

  /**
   * Get story context - must be implemented by subclass.
   * @throws Error if required data is missing
   */
  abstract getStoryContext(): StoryContext;

  /**
   * Build premise string - must be implemented by subclass.
   */
  abstract buildPremise(): string;

  /**
   * Check if characters already exist.
   * Default: false (override in BookCreatorDataProvider)
   */
  hasExistingCharacters(): boolean {
    return false;
  }

  /**
   * Load existing characters.
   * Default: empty array (override in BookCreatorDataProvider)
   */
  async getExistingCharacters(): Promise<ExistingCharacterEntity[]> {
    return [];
  }

  /**
   * Check if character extraction is needed.
   * Default: true (override in BookCreatorDataProvider)
   */
  needsCharacterExtraction(): boolean {
    return true;
  }

  /**
   * Get extraction mode for character extraction.
   * Default: 'all-characters' (override in StorySparkDataProvider)
   */
  getCharacterExtractionMode(): CharacterExtractionMode {
    return 'all-characters';
  }

  /**
   * Get sections for extraction.
   * Default: return all sections (override in StorySparkDataProvider for limit)
   */
  getSectionsForExtraction(sections: SectionContent[]): SectionContent[] {
    return sections;
  }

  /**
   * Get max sections for extraction.
   * Default: Infinity (override in StorySparkDataProvider)
   */
  getMaxSectionsForExtraction(): number {
    return Infinity;
  }

  /**
   * Get personalization data.
   * Default: undefined (override in StorySparkDataProvider)
   */
  getPersonalization(): { childName?: string; childAge?: number } | undefined {
    return undefined;
  }

  /**
   * Transform existing characters to IllustrationCharacter format.
   * Default: empty array (Story Spark/Whiteboard need extraction)
   */
  transformToIllustrationCharacters(_existing: ExistingCharacterEntity[]): IllustrationCharacter[] {
    return [];
  }

  /**
   * Check if a section has content for illustration.
   * Default: Check selectedDraft.content (Book Creator / Section Creator pattern)
   * Override in StorySparkDataProvider for direct content field.
   */
  sectionHasContent(section: RawSectionData): boolean {
    return !!this.getSectionContent(section);
  }

  /**
   * Extract content from a section.
   * Default: Use selectedDraft.content (Book Creator / Section Creator pattern)
   * Override in StorySparkDataProvider for direct content field.
   */
  getSectionContent(section: RawSectionData): string {
    return section.selectedDraft?.content || '';
  }
}
