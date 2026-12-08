/**
 * BookCreatorDataProvider
 *
 * Provider for Book Creator illustration workflow.
 * Data source: book_data.book (genre, plot, narrative) + cnt_entities (characters)
 *
 * Characteristics:
 * - Characters: Already exist in cnt_entities (no LLM extraction needed)
 * - Style tags: Based on genre
 * - Max sections: All (no limit)
 * - Premise: Combined from genre + plot + narrative descriptions
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { BookCreationMode } from '@/components/shared/ExportStudio/types';
import { apiClient } from '@/lib/services/api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { logger } from '@/lib/logging';
import { BaseIllustrationDataProvider } from './IllustrationDataProvider';
import type {
  StoryContext,
  ExistingCharacterEntity,
  ProviderConstructorParams,
} from './types';

/**
 * Entity row returned from API.
 */
interface EntityRow {
  id: string;
  entityType: string;
  name: string;
  description?: string;
  data?: {
    appearance?: string;
    strengths?: string[];
    [key: string]: unknown;
  };
}

export class BookCreatorDataProvider extends BaseIllustrationDataProvider {
  readonly mode: BookCreationMode = 'book-creator';

  /** Cached characters (loaded once) */
  private cachedCharacters: ExistingCharacterEntity[] | null = null;

  constructor(params: ProviderConstructorParams) {
    super(params);

    // Fail fast: Book Creator requires book metadata
    if (!this.bookData.book) {
      throw new Error('BookCreatorDataProvider: Missing book metadata in book_data');
    }

    // Fail fast: Book Creator needs at least genre OR plot for premise
    if (!this.bookData.book.genre && !this.bookData.book.plot) {
      throw new Error('BookCreatorDataProvider: Missing genre and plot - cannot build premise');
    }
  }

  /**
   * Get story context from Book Creator metadata.
   */
  getStoryContext(): StoryContext {
    const book = this.bookData.book!;

    return {
      title: book.title || 'Untitled',
      premise: this.buildPremise(),
      setting: book.setting
        ? {
            name: book.setting.name,
            description: book.setting.description,
          }
        : undefined,
    };
  }

  /**
   * Build premise from genre + plot + narrative descriptions.
   */
  buildPremise(): string {
    const book = this.bookData.book!;
    const parts: string[] = [];

    if (book.genre?.description) {
      parts.push(book.genre.description);
    }

    if (book.plot?.description) {
      parts.push(book.plot.description);
    }

    if (book.narrative?.description) {
      parts.push(book.narrative.description);
    }

    if (parts.length === 0) {
      throw new Error('BookCreatorDataProvider: No descriptions available for premise');
    }

    return parts.join(' ');
  }

  /**
   * Book Creator has existing characters in cnt_entities.
   */
  hasExistingCharacters(): boolean {
    return true;
  }

  /**
   * Book Creator doesn't need LLM character extraction.
   */
  needsCharacterExtraction(): boolean {
    return false;
  }

  /**
   * Load existing characters from cnt_entities via API.
   * Results are cached after first load.
   */
  async getExistingCharacters(): Promise<ExistingCharacterEntity[]> {
    // Return cached if available
    if (this.cachedCharacters !== null) {
      return this.cachedCharacters;
    }

    const worldId = this.bookData.book?.worldId;
    if (!worldId) {
      logger.warn('BookCreatorDataProvider: No worldId, cannot load characters');
      this.cachedCharacters = [];
      return [];
    }

    try {
      const response = await apiClient.get(API_ENDPOINTS.WORLD_ENTITIES(worldId));
      const entities: EntityRow[] = (response as { entities?: EntityRow[] }).entities || [];

      // Filter to only character entities
      const characters = entities
        .filter((e) => e.entityType === 'character')
        .map((e): ExistingCharacterEntity => ({
          id: e.id,
          name: e.name,
          description: e.description,
          appearance: e.data?.appearance,
          traits: e.data?.strengths,
        }));

      logger.debug('BookCreatorDataProvider: Loaded characters', {
        context: 'BookCreatorDataProvider.getExistingCharacters',
        metadata: { count: characters.length },
      });

      this.cachedCharacters = characters;
      return characters;
    } catch (error) {
      logger.error('BookCreatorDataProvider: Failed to load characters', {
        context: 'BookCreatorDataProvider.getExistingCharacters',
        metadata: { error: error instanceof Error ? error.message : 'Unknown' },
      });
      throw error; // Fail fast - don't silently return empty
    }
  }

  /**
   * Transform existing character entities to IllustrationCharacter format.
   */
  transformToIllustrationCharacters(existing: ExistingCharacterEntity[]): IllustrationCharacter[] {
    return existing.map((char): IllustrationCharacter => {
      // Build visual description from available data
      const descriptionParts: string[] = [];

      if (char.description) {
        descriptionParts.push(char.description);
      }

      if (char.appearance) {
        descriptionParts.push(char.appearance);
      }

      if (char.traits?.length) {
        descriptionParts.push(`Traits: ${char.traits.join(', ')}`);
      }

      const visualDescription = descriptionParts.join(' ');

      if (!visualDescription) {
        throw new Error(
          `BookCreatorDataProvider: Character "${char.name}" has no description or appearance`
        );
      }

      return {
        id: char.id,
        entityId: char.id, // entity-linked by construction — char.id IS the entity id
        source: 'book-creator',
        defaultRender: {
          visualDescription,
        },
      };
    });
  }
}
