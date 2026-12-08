/**
 * WhiteboardDataProvider
 *
 * Provider for Whiteboard Story illustration workflow.
 * Data source: book_data.book.whiteboardStoryConfig.concept
 *
 * Characteristics:
 * - Characters: Extraction needed (all-characters mode, max 5)
 * - Style tags: Default book-creator tags
 * - Max sections: All (no limit)
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import type { BookCreationMode } from '@/components/shared/ExportStudio/types';
import { BaseIllustrationDataProvider } from './IllustrationDataProvider';
import type {
  StoryContext,
  ProviderConstructorParams,
} from './types';

export class WhiteboardDataProvider extends BaseIllustrationDataProvider {
  readonly mode: BookCreationMode = 'whiteboard-story';

  constructor(params: ProviderConstructorParams) {
    super(params);

    // R39: concept is no longer mandatory — after the phase E drop only
    // title/premise/setting/tone live on book_data.book.whiteboardStoryConfig
    // .concept. Characters come from cnt_entities via the extract hook. We
    // still warn so broken books surface in logs.
    if (!this.bookData.book?.whiteboardStoryConfig) {
      throw new Error('WhiteboardDataProvider: Missing whiteboardStoryConfig in book_data');
    }
  }

  /**
   * Get concept from whiteboard config. Can be undefined when the character
   * fields have been dropped (post-R39) but the scaffold still exists.
   */
  private getConcept() {
    return this.bookData.book!.whiteboardStoryConfig?.concept;
  }

  /**
   * Get story context from Whiteboard concept.
   *
   * R39: mainCharacter / supportingCharacters are deprecated in this return
   * shape — after the phase E SQL drop they will be empty. Consumers that
   * need character metadata should call `loadBookCharacterDetails(bookId)`
   * (server) or `useBookCharacters(bookId)` (client) and merge it in
   * themselves. We keep the legacy fields here during the migration window
   * so existing callers don't break.
   */
  getStoryContext(): StoryContext {
    const concept = this.getConcept();
    const titleFallback = this.bookData.book?.title ?? '';
    if (!concept) {
      return { title: titleFallback, premise: '' };
    }

    return {
      title: concept.title || titleFallback,
      premise: concept.premise,
      mainCharacter: concept.mainCharacter
        ? {
            name: concept.mainCharacter.name,
            description: concept.mainCharacter.description,
            traits: concept.mainCharacter.traits,
          }
        : undefined,
      supportingCharacters: concept.supportingCharacters,
      setting: concept.setting
        ? {
            name: concept.setting.name,
            description: concept.setting.description,
            atmosphere: concept.setting.atmosphere,
          }
        : undefined,
      tone: concept.tone,
    };
  }

  /**
   * Build premise from whiteboard concept. Returns empty string when the
   * concept scaffold has been migrated away.
   */
  buildPremise(): string {
    return this.getConcept()?.premise ?? '';
  }

}
