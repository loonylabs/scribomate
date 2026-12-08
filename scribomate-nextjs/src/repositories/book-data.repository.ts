/**
 * BookDataRepository
 *
 * Encapsulates the read-merge-write pattern for the `book_data` JSONB column
 * in `cnt_books`. This is the SINGLE source of truth for book_data mutations.
 *
 * Used by:
 * - Agent phase handlers (via injected service-role client)
 * - API routes (via default SSR client, optional)
 *
 * Key invariant: Every write auto-bumps `_meta.saveCount` and `_meta.saveTime`
 * to ensure the frontend's `migrateToV3()` never strips data.
 *
 * @since Shared Persistence Layer
 */

import type { RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type {
  AdventureSectionContext,
  BookDataAdventuresField,
} from '@/shared/types/adventure.types';

/**
 * BookDataRepository requires a client — no fallback to createClient().
 * The agent passes createExportServiceClient(), API routes pass their SSR client.
 */
export class BookDataRepository {
  constructor(private readonly client: RepositoryClient) {}

  /**
   * Read current book_data and world_id from cnt_books.
   */
  async readBookData(bookId: string): Promise<{
    bookData: Record<string, unknown>;
    worldId: string | null;
  }> {
    try {
      const { data, error } = await this.client
        .from('cnt_books')
        .select('book_data, world_id')
        .eq('id', bookId)
        .single();

      if (error) throw error;

      return {
        bookData: (data.book_data as Record<string, unknown>) || {},
        worldId: data.world_id as string | null,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to read book_data', {
        context: 'BookDataRepository.readBookData',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Core: read → apply updater → bump _meta → write back.
   * All book_data mutations should go through this method.
   */
  async updateBookData(
    bookId: string,
    updater: (current: Record<string, unknown>) => Record<string, unknown>
  ): Promise<void> {
    try {
      // 1. Read current
      const { bookData: current } = await this.readBookData(bookId);

      // 2. Apply updater
      const updated = updater(current);

      // 3. Bump _meta
      const currentMeta = (updated._meta as Record<string, unknown>) || {};
      updated._meta = {
        ...currentMeta,
        version: '3.0',
        saveTime: new Date().toISOString(),
        saveCount: ((currentMeta.saveCount as number) || 0) + 1,
        currentMode: currentMeta.currentMode || 'book',
      };

      // 4. Write back
      const { error } = await this.client
        .from('cnt_books')
        .update({ book_data: updated as unknown as Json })
        .eq('id', bookId);

      if (error) throw error;

      logger.debug('book_data updated', {
        context: 'BookDataRepository.updateBookData',
        metadata: { bookId, saveCount: (updated._meta as Record<string, unknown>).saveCount },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update book_data', {
        context: 'BookDataRepository.updateBookData',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Initialize book_data for a new or pre-existing book.
   * Sets _meta.version: '3.0', language, bookType, creationMode, _agent.
   */
  async initializeBookData(bookId: string, input: {
    language: 'de' | 'en';
    bookType: string;
    creationMode: string;
    agentMetadata?: { generated: boolean; concept: string };
  }): Promise<void> {
    await this.updateBookData(bookId, (current) => ({
      ...current,
      book: {
        ...((current.book || {}) as Record<string, unknown>),
        language: input.language,
        bookType: input.bookType,
        creationMode: input.creationMode,
      },
      ...(input.agentMetadata ? { _agent: input.agentMetadata } : {}),
    }));
  }

  /**
   * Set a single entity field in book_data.book (genre, setting, audience, plot, narrative, style).
   */
  async setBookEntity(bookId: string, key: string, value: unknown): Promise<void> {
    await this.updateBookData(bookId, (current) => ({
      ...current,
      book: {
        ...((current.book || {}) as Record<string, unknown>),
        [key]: value,
      },
    }));
  }

  /**
   * Set world_id on cnt_books row AND book_data.book.worldId.
   */
  async setWorldId(bookId: string, worldId: string): Promise<void> {
    try {
      // 1. Update the world_id column
      const { error: colError } = await this.client
        .from('cnt_books')
        .update({ world_id: worldId })
        .eq('id', bookId);

      if (colError) throw colError;

      // 2. Update book_data.book.worldId via the standard updater
      await this.updateBookData(bookId, (current) => ({
        ...current,
        book: {
          ...((current.book || {}) as Record<string, unknown>),
          worldId,
        },
      }));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to set world_id', {
        context: 'BookDataRepository.setWorldId',
        metadata: { bookId, worldId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Update the title column on cnt_books.
   */
  async updateTitle(bookId: string, title: string): Promise<void> {
    try {
      const { error } = await this.client
        .from('cnt_books')
        .update({ title })
        .eq('id', bookId);

      if (error) throw error;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update title', {
        context: 'BookDataRepository.updateTitle',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Merge whiteboard story config into book_data.book and update title.
   */
  async setWhiteboardStoryConfig(
    bookId: string,
    config: Record<string, unknown>,
    title: string
  ): Promise<void> {
    try {
      // Read current
      const { bookData: current } = await this.readBookData(bookId);

      // Preserve feature-specific markers ('spark' for legacy Story-Spark
      // books, 'mira' for Mira Cards) when they were set pre-pipeline by
      // their respective seed-dispatch helpers. Otherwise default to
      // 'whiteboard-story' (the manual flow's marker).
      const currentBook = (current.book || {}) as Record<string, unknown>;
      const existingMode = currentBook.creationMode;
      const creationMode =
        existingMode === 'spark' || existingMode === 'mira'
          ? existingMode
          : 'whiteboard-story';

      // Build updated book_data
      const updated: Record<string, unknown> = {
        ...current,
        book: {
          ...currentBook,
          creationMode,
          whiteboardStoryConfig: config,
        },
      };

      // Bump _meta
      const currentMeta = (updated._meta as Record<string, unknown>) || {};
      updated._meta = {
        ...currentMeta,
        version: '3.0',
        saveTime: new Date().toISOString(),
        saveCount: ((currentMeta.saveCount as number) || 0) + 1,
        currentMode: currentMeta.currentMode || 'book',
      };

      // Write book_data + title in one update
      const { error } = await this.client
        .from('cnt_books')
        .update({
          book_data: updated as unknown as Json,
          title,
        })
        .eq('id', bookId);

      if (error) throw error;

      logger.info('Whiteboard story config saved', {
        context: 'BookDataRepository.setWhiteboardStoryConfig',
        metadata: { bookId, title },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to save whiteboard story config', {
        context: 'BookDataRepository.setWhiteboardStoryConfig',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Persist Adventure-Mode meta into `book_data.adventures`. Read-Merge-Write
   * keeps siblings (`book`, `illustration`, etc.) untouched. Bumps `_meta`
   * counter like setWhiteboardStoryConfig.
   *
   * Called by the lazy `/api/adventure/extract/initiate` route when the user
   * opens the Adventure card in the Export Studio.
   */
  async setAdventuresMeta(
    bookId: string,
    adventures: Record<string, unknown>,
  ): Promise<void> {
    try {
      const { bookData: current } = await this.readBookData(bookId);

      const updated: Record<string, unknown> = {
        ...current,
        adventures,
      };

      const currentMeta = (updated._meta as Record<string, unknown>) || {};
      updated._meta = {
        ...currentMeta,
        version: '3.0',
        saveTime: new Date().toISOString(),
        saveCount: ((currentMeta.saveCount as number) || 0) + 1,
        currentMode: currentMeta.currentMode || 'book',
      };

      const { error } = await this.client
        .from('cnt_books')
        .update({ book_data: updated as unknown as Json })
        .eq('id', bookId);

      if (error) throw error;

      logger.info('Adventures meta saved', {
        context: 'BookDataRepository.setAdventuresMeta',
        metadata: { bookId, isPlayable: adventures.isPlayable },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to save adventures meta', {
        context: 'BookDataRepository.setAdventuresMeta',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Typed reader for `book_data.adventures`. Returns undefined when the
   * field isn't present (book has never run the Adventure Prep pipeline).
   *
   * Used by the AdventurePrepPipeline to inspect existing
   * compressedSections + hashes for partial cache invalidation.
   */
  async getAdventuresMeta(
    bookId: string,
  ): Promise<BookDataAdventuresField | undefined> {
    const { bookData } = await this.readBookData(bookId);
    const adventures = bookData.adventures;
    if (!adventures || typeof adventures !== 'object') return undefined;
    return adventures as BookDataAdventuresField;
  }

  /**
   * Persist structured section contexts into
   * `book_data.adventures.sectionContexts`. Read-merge-write keeps
   * sibling fields under `adventures.*` (hooks, isPlayable, extractedAt)
   * intact — only `sectionContexts` is replaced.
   *
   * Called by the AdventurePrepPipeline after the parallel
   * extract-section-context phase succeeds. Bumps `_meta` like
   * setAdventuresMeta.
   */
  async setAdventuresSectionContexts(
    bookId: string,
    entries: AdventureSectionContext[],
  ): Promise<void> {
    try {
      const { bookData: current } = await this.readBookData(bookId);
      const prevAdventures =
        (current.adventures as Record<string, unknown> | undefined) ?? {};

      const updated: Record<string, unknown> = {
        ...current,
        adventures: {
          ...prevAdventures,
          sectionContexts: entries,
        },
      };

      const currentMeta = (updated._meta as Record<string, unknown>) || {};
      updated._meta = {
        ...currentMeta,
        version: '3.0',
        saveTime: new Date().toISOString(),
        saveCount: ((currentMeta.saveCount as number) || 0) + 1,
        currentMode: currentMeta.currentMode || 'book',
      };

      const { error } = await this.client
        .from('cnt_books')
        .update({ book_data: updated as unknown as Json })
        .eq('id', bookId);

      if (error) throw error;

      logger.info('Adventures sectionContexts saved', {
        context: 'BookDataRepository.setAdventuresSectionContexts',
        metadata: { bookId, count: entries.length },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to save adventures sectionContexts', {
        context: 'BookDataRepository.setAdventuresSectionContexts',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Shallow-merge fields into existing book_data.illustration without touching
   * other illustration sub-keys (audio, videoDirector, sttTimestamps, sceneMapping, momentLayout, etc.).
   * This is the "atomic patch" — only the specified fields are updated.
   *
   * Use this for incremental saves during the illustration phase.
   * Use updateIllustration() only for the final consistency checkpoint.
   *
   * @since Fix: Agent Pipeline Restart + Data Loss
   */
  async updateIllustrationFields(
    bookId: string,
    fields: Record<string, unknown>
  ): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      return {
        ...current,
        illustration: {
          ...illustration,
          ...fields,
        },
      };
    });
  }

  /**
   * Replace book_data.illustration (full object).
   * Used by the illustration phase for incremental saves.
   */
  async updateIllustration(bookId: string, illustration: unknown): Promise<void> {
    await this.updateBookData(bookId, (current) => ({
      ...current,
      illustration,
    }));
  }

  /**
   * Set book_data.illustration.videoDirector (persisted director output).
   * Used by the video-director phase.
   * @since Pipeline Split v1.0
   */
  async updateVideoDirectorOutput(bookId: string, videoDirector: unknown): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      return {
        ...current,
        illustration: {
          ...illustration,
          videoDirector,
        },
      };
    });
  }

  /**
   * Set book_data.illustration.sttTimestamps (cached STT data per section).
   * Used by the speech-aware video-director phase.
   * @since Speech-Aware Timeline Director v1.0
   */
  async updateSttTimestamps(bookId: string, sttTimestamps: unknown): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      return {
        ...current,
        illustration: {
          ...illustration,
          sttTimestamps,
        },
      };
    });
  }

  /**
   * Set book_data.illustration.sceneMapping (sentence-to-moment mapping).
   * Used by the speech-aware video-director phase.
   * @since Speech-Aware Timeline Director v1.0
   */
  async updateSceneMapping(bookId: string, sceneMapping: unknown): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      return {
        ...current,
        illustration: {
          ...illustration,
          sceneMapping,
        },
      };
    });
  }

  /**
   * Set image data on a specific moment in book_data.illustration.sections[sectionId].moments[].
   * Used by the section-image export worker to persist image data server-side,
   * ensuring book_data is updated even if the frontend polling times out.
   * No-op if section or moment is not found (non-fatal).
   * @since Backend Image Persistence v1.0
   */
  async updateMomentImage(
    bookId: string,
    sectionId: string,
    momentId: string,
    imageData: { storagePath: string; imageUrl: string; prompt: string; generatedAt: string; aspectRatio?: string }
  ): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      const sections = (illustration.sections || {}) as Record<string, unknown>;
      const section = sections[sectionId] as Record<string, unknown> | undefined;

      if (!section || !Array.isArray(section.moments)) {
        logger.warn('updateMomentImage: section or moments array not found', {
          context: 'BookDataRepository.updateMomentImage',
          metadata: { bookId, sectionId, momentId },
        });
        return current;
      }

      const momentFound = section.moments.some((m: Record<string, unknown>) => m.id === momentId);
      if (!momentFound) {
        logger.warn('updateMomentImage: moment not found in section', {
          context: 'BookDataRepository.updateMomentImage',
          metadata: { bookId, sectionId, momentId },
        });
        return current;
      }

      const updatedMoments = section.moments.map((m: Record<string, unknown>) => {
        if (m.id !== momentId) return m;
        return { ...m, image: imageData };
      });

      return {
        ...current,
        illustration: {
          ...illustration,
          sections: {
            ...sections,
            [sectionId]: { ...section, moments: updatedMoments },
          },
        },
      };
    });
  }

  /**
   * Set image data on a specific character in book_data.illustration.characters[].
   * Supports multi-outfit characters by updating the active/specific outfit if provided.
   *
   * @param bookId - Book ID
   * @param characterId - Character ID
   * @param imageData - New image data
   * @param additionalFields - Optional fields (e.g., optimizedPrompt)
   * @param variantId - Optional: target variant ID. If omitted, writes to
   *   the character's `defaultRender` (R40 replaces the legacy top-level
   *   image field). R40: renamed from `outfitId`.
   * @since R40 (2026-04-19) — replaces the former outfit-based dual-write.
   *   Writes to `variantRenders[variantId]` or `defaultRender`.
   */
  async updateCharacterImage(
    bookId: string,
    characterId: string,
    imageData: { storagePath: string; imageUrl: string; prompt: string; generatedAt: string },
    additionalFields?: { optimizedPrompt?: string; visualDescription?: string; visualDescriptionEnglish?: string },
    variantId?: string
  ): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      const characters = illustration.characters as Array<Record<string, unknown>> | undefined;

      if (!Array.isArray(characters)) {
        logger.warn('updateCharacterImage: characters array not found', {
          context: 'BookDataRepository.updateCharacterImage',
          metadata: { bookId, characterId },
        });
        return current;
      }

      const charIdx = characters.findIndex((c) => c.id === characterId);
      if (charIdx === -1) {
        logger.warn('updateCharacterImage: character not found', {
          context: 'BookDataRepository.updateCharacterImage',
          metadata: { bookId, characterId },
        });
        return current;
      }

      const character = { ...characters[charIdx] };

      // Build the render patch from the incoming image + optional cached fields.
      const renderPatch: Record<string, unknown> = {
        image: imageData,
        ...(additionalFields?.optimizedPrompt !== undefined && { optimizedPrompt: additionalFields.optimizedPrompt }),
        ...(additionalFields?.visualDescription !== undefined && { visualDescription: additionalFields.visualDescription }),
        ...(additionalFields?.visualDescriptionEnglish !== undefined && { visualDescriptionEnglish: additionalFields.visualDescriptionEnglish }),
      };

      if (variantId) {
        // Variant render: merge into variantRenders[variantId].
        const currentRenders = (character.variantRenders && typeof character.variantRenders === 'object')
          ? character.variantRenders as Record<string, Record<string, unknown>>
          : {};
        const existing = currentRenders[variantId] || {};
        character.variantRenders = {
          ...currentRenders,
          [variantId]: { ...existing, ...renderPatch },
        };
      } else {
        // Default render: merge into defaultRender.
        const existing = (character.defaultRender && typeof character.defaultRender === 'object')
          ? character.defaultRender as Record<string, unknown>
          : {};
        character.defaultRender = { ...existing, ...renderPatch };
      }

      const updatedCharacters = [...characters];
      updatedCharacters[charIdx] = character;

      return {
        ...current,
        illustration: {
          ...illustration,
          characters: updatedCharacters,
        },
      };
    });
  }

  /**
   * Set book_data.illustration.momentLayout.timeline (deep merge).
   */
  async updateTimeline(bookId: string, timeline: unknown): Promise<void> {
    await this.updateBookData(bookId, (current) => {
      const illustration = (current.illustration || {}) as Record<string, unknown>;
      const momentLayout = (illustration.momentLayout || {}) as Record<string, unknown>;
      return {
        ...current,
        illustration: {
          ...illustration,
          momentLayout: {
            ...momentLayout,
            timeline,
          },
        },
      };
    });
  }
}

/**
 * Factory function.
 * Unlike other repositories, BookDataRepository REQUIRES a client
 * (no fallback to SSR createClient) because its primary consumer
 * is the agent pipeline which runs without cookie context.
 */
export function createBookDataRepository(client: RepositoryClient): BookDataRepository {
  return new BookDataRepository(client);
}
