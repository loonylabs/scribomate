/**
 * Context Metadata Extractor
 *
 * Extracts metadata about which book entities are present in a BookContext.
 * Used for conditional prompt composition.
 *
 * @module lib/ai/services/context-metadata-extractor
 */

import { BookContext } from '@/shared/utils/request-parser/data-extractor';
import { BookContextMetadata } from '../prompts/types';

/**
 * Service for extracting metadata from BookContext.
 *
 * @example
 * ```typescript
 * const context = { genre: {...}, characters: [{...}] };
 * const metadata = ContextMetadataExtractor.extract(context);
 * // metadata.hasGenre === true
 * // metadata.hasCharacters === true
 * // metadata.characterCount === 1
 * ```
 */
export class ContextMetadataExtractor {
  /**
   * Extracts presence flags for all book entities.
   *
   * @param bookContext - The book context to analyze
   * @returns Metadata object with boolean flags for each entity type
   */
  static extract(bookContext?: BookContext): BookContextMetadata {
    if (!bookContext) {
      return {
        hasGenre: false,
        hasSetting: false,
        hasPlot: false,
        hasCharacters: false,
        hasNarrative: false,
        hasStyle: false,
        hasAudience: false,
      };
    }

    return {
      hasGenre: !!bookContext.genre,
      hasSetting: !!bookContext.setting,
      hasPlot: !!bookContext.plot,
      hasCharacters: Array.isArray(bookContext.characters) && bookContext.characters.length > 0,
      hasNarrative: !!bookContext.narrative,
      hasStyle: !!bookContext.style,
      hasAudience: !!bookContext.audience,
      characterCount: Array.isArray(bookContext.characters) ? bookContext.characters.length : 0,
    };
  }
}

export default ContextMetadataExtractor;
