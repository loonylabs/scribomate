import {
  SectionBeat,
  PageDraft,
  PolishedPage,
  ReflectionFeedback,
  SectionSummary,
} from '@/shared/types/wizard.types';
import { logger } from '@/lib/logging';
import type { BookCreatorSeriesContext } from '@/shared/utils/FlatFormatter/presets/OtherEpisodesPreset';

// NOTE: Interface order matters for Turbopack - define dependencies first

export interface SectionContext {
  sectionNr: number;
  sectionId?: string;
  name: string;
  description?: string;
  summary?: SectionSummary;
  beat?: SectionBeat;
  fullDraft?: string;
}

export interface BookContext {
  bookType?: string;
  genre?: any;
  worldLore?: any;  // WorldLore for world-level consistency
  seriesContext?: BookCreatorSeriesContext;  // Series context for episode consistency
  setting?: any;
  audience?: any;
  plot?: any;
  narrative?: any;
  style?: any;
  characters?: any[];
  sections?: any[];
  storyConcept?: any;  // For whiteboard-story / story-spark books (concept-based context)
  currentBeat?: SectionBeat;
  currentDraft?: PageDraft;
  currentPolish?: PolishedPage;
  reflectionFeedback?: ReflectionFeedback;
  previousSections?: SectionContext[];
  nextSections?: SectionContext[];
  previousSectionTransition?: string;
  nextSectionInfo?: string;
  [key: string]: any;
}

export interface ExtractedContextData {
  userInstruction?: string;
  sectionData?: any;
  currentBeat?: SectionBeat;
  currentDraft?: PageDraft;
  currentPolish?: PolishedPage;
  reflectionFeedback?: ReflectionFeedback;
  previousSections?: SectionContext[];
  nextSections?: SectionContext[];
  bookContext?: BookContext;
  [key: string]: any;
}

export interface ParsedRequest {
  prompt?: {
    bookContext?: BookContext;
    userInstruction?: string;
    bookCreatorData?: any;
    sectionData?: any;
    sectionSummaries?: any[];
    lastSectionFullText?: string;
    sectionSummary?: any;
    sections?: any[];
    currentSectionIndex?: number;
    sectionBeats?: SectionBeat[];
    scribomateBookData?: any;
    [key: string]: any;
  };
  bookContext?: BookContext;
  userInstruction?: string;
  bookCreatorData?: any;
  sectionData?: any;
  sectionSummaries?: any[];
  lastSectionFullText?: string;
  sectionSummary?: any;
  sections?: any[];
  currentSectionIndex?: number;
  sectionBeats?: SectionBeat[];
  scribomateBookData?: any;
  // Characters from WorldContext (cnt_entities) - Entity Schema Refactoring
  characters?: any[];
  // BookSections from SectionContext (cnt_book_sections) - Entity Schema Refactoring
  // Used to extract previous section content (rewrite/draft) for AI context
  bookSections?: any[];
  beat?: SectionBeat;
  draft?: PageDraft;
  polish?: any;
  reflectionFeedback?: any;
  [key: string]: any;
}

/**
 * Helper method to extract entity data with compression support
 */
function getEntityWithCompression(
  entity: any,
  compressionPrefs: any,
  entityKey: string
): any {
  if (!entity) return entity;

  const useCompression = compressionPrefs?.[entityKey] ?? false;

  if (useCompression && entity._compression?.compressed) {
    logger.info(`Using compressed data for ${entityKey}`, {
      context: 'DataExtractor',
      metadata: {
        entityKey,
        originalSize: JSON.stringify(entity).length,
        compressedSize: entity._compression.compressed.length,
        reduction: entity._compression.metrics?.reductionPercentage,
      },
    });
    return entity._compression.compressed;
  }

  if (Array.isArray(entity)) {
    return entity.map(item => {
      if (item && typeof item === 'object' && item._compression?.compressed && useCompression) {
        logger.info(`Using compressed data for ${entityKey} item`, {
          context: 'DataExtractor',
          metadata: {
            entityKey,
            itemId: item.id || item._id,
            compressedSize: item._compression.compressed.length,
          },
        });
        return item._compression.compressed;
      }
      return item;
    });
  }

  return entity;
}

/**
 * Derive sectionId using EXACT same logic as frontend getSectionId
 */
function deriveSectionId(section: any, index: number): string {
  const id = `section-${index}`;
  if (section.id && section.id !== id) {
    logger.debug('Section has UUID different from index-based ID', {
      context: 'DataExtractor.deriveSectionId',
      metadata: {
        indexBasedId: id,
        sectionUuid: section.id,
        sectionIndex: index,
        sectionName: section.name,
      },
    });
  }
  return id;
}

/**
 * Extract section contexts (metadata + optional enrichment)
 *
 * @param sections - Array of section definitions (name, description)
 * @param startIndex - Starting index for extraction
 * @param count - Number of sections to extract
 * @param sectionSummaries - Legacy array of summaries (deprecated, fallback only)
 * @param scribomateBookData - Full book data for beat extraction
 * @param bookSections - BookSections from cnt_book_sections table (primary source for summaries)
 */
function extractSectionContexts(
  sections: any[],
  startIndex: number,
  count: number,
  sectionSummaries?: any[],
  scribomateBookData?: any,
  bookSections?: any[]
): SectionContext[] {
  const contexts: SectionContext[] = [];
  const endIndex = Math.min(startIndex + count, sections.length);

  for (let i = startIndex; i < endIndex; i++) {
    const section = sections[i];
    if (!section) continue;

    const sectionId = deriveSectionId(section, i);
    const context: SectionContext = {
      sectionNr: i + 1,
      sectionId,
      name: section.name || 'Unbekannt',
      description: section.description,
    };

    // Priority: bookSections (new normalized storage) > sectionSummaries (deprecated)
    // bookSections contains the pipeline data from cnt_book_sections table
    if (bookSections?.[i]?.summary) {
      context.summary = bookSections[i].summary;
    } else if (sectionSummaries?.[i]) {
      context.summary = sectionSummaries[i];
    }

    if (scribomateBookData?.book?.finalizedSections?.[sectionId]?.beat) {
      context.beat = scribomateBookData.book.finalizedSections[sectionId].beat.beat;
    }

    contexts.push(context);
  }

  return contexts;
}

/**
 * Extract context data from request body.
 * This is the primary data extraction layer.
 */
export function extractContextData(requestBody: any): ExtractedContextData {
  // Handle old string format
  if (typeof requestBody === 'string') {
    return { userInstruction: requestBody };
  }

  const parsed = requestBody as ParsedRequest;
  const result: ExtractedContextData = {};

  // Extract userInstruction
  if (parsed.prompt?.userInstruction) {
    result.userInstruction = parsed.prompt.userInstruction;
  } else if (parsed.userInstruction) {
    result.userInstruction = parsed.userInstruction;
  }

  const scribomateBookData = parsed.scribomateBookData || parsed.prompt?.scribomateBookData;

  // Extract bookContext
  let bookContext: BookContext | undefined;

  if (parsed.prompt?.bookContext) {
    bookContext = parsed.prompt.bookContext;
  }

  if (scribomateBookData?.book) {
    const compressionPrefs = scribomateBookData?.ui?.bookCreator?.compressionViewPreferences || {};

    // Priority: Use characters from request body (WorldContext/cnt_entities) over scribomateBookData.book.characters (deprecated JSONB)
    // This supports the Entity Schema Refactoring where characters are now stored in cnt_entities table
    const charactersSource = parsed.characters || scribomateBookData.book.characters;

    bookContext = {
      ...(bookContext || {}),
      bookType: scribomateBookData.book.bookType,
      genre: getEntityWithCompression(scribomateBookData.book.genre, compressionPrefs, 'genre'),
      worldLore: scribomateBookData.book.worldLore,  // WorldLore for consistency across episodes
      seriesContext: scribomateBookData.book.seriesContext,  // Series context for episode consistency
      setting: getEntityWithCompression(scribomateBookData.book.setting, compressionPrefs, 'setting'),
      plot: getEntityWithCompression(scribomateBookData.book.plot, compressionPrefs, 'plot'),
      narrative: getEntityWithCompression(scribomateBookData.book.narrative, compressionPrefs, 'narrative'),
      style: getEntityWithCompression(scribomateBookData.book.style, compressionPrefs, 'style'),
      audience: getEntityWithCompression(scribomateBookData.book.audience, compressionPrefs, 'audience'),
      characters: getEntityWithCompression(charactersSource, compressionPrefs, 'character'),
      sections: scribomateBookData.book.sections,
    };
  }

  // Extract story concept for concept-based books (whiteboard-story, story-spark)
  // These books don't have top-level entity fields (genre, setting, etc.) —
  // their context lives in the concept object instead.
  // Priority: completed config > in-progress draft > story-spark top-level
  if (scribomateBookData) {
    const concept =
      scribomateBookData.book?.whiteboardStoryConfig?.concept ||  // Whiteboard Story (completed)
      scribomateBookData.book?.whiteboardStoryDraft?.concept ||   // Whiteboard Story (draft/preview)
      scribomateBookData.concept;                                  // Story Spark

    if (concept) {
      if (!bookContext) {
        bookContext = { bookType: scribomateBookData.book?.bookType };
      }
      bookContext.storyConcept = concept;
    }
  }

  // Fallback to legacy bookContext
  if (!bookContext && parsed.bookContext) {
    bookContext = parsed.bookContext;
  }

  result.bookContext = bookContext;

  // Extract wizard-specific data from top-level (canonical)
  result.currentBeat = parsed.beat || bookContext?.currentBeat;
  result.currentDraft = parsed.draft || bookContext?.currentDraft;
  result.currentPolish = parsed.polish || bookContext?.currentPolish;
  result.reflectionFeedback = parsed.reflectionFeedback || bookContext?.reflectionFeedback;

  // Consolidate all other top-level fields into the result
  const extractedFields = [
    'bookCreatorData', 'sectionData', 'sectionSummaries', 'lastSectionFullText',
    'sectionSummary', 'sections', 'currentSectionIndex', 'sectionBeats'
  ];

  extractedFields.forEach((field: string) => {
    // CRITICAL FIX: Use 'in' operator instead of truthiness check
    // This allows falsy values like 0, empty string, false to be properly extracted
    if (field in parsed) {
      result[field] = parsed[field];
    } else if (parsed.prompt && field in parsed.prompt) {
      result[field] = parsed.prompt[field];
    }
  });

  // If sections are in bookContext, they should be the source of truth
  const sections = bookContext?.sections || result.sections;
  const currentSectionIndex = result.currentSectionIndex;
  const sectionSummaries = result.sectionSummaries;
  // BookSections from SectionContext (cnt_book_sections table)
  // This is the normalized storage after Entity Schema Refactoring
  const bookSections = parsed.bookSections;

  // Extract previous sections
  if (sections && typeof currentSectionIndex === 'number' && currentSectionIndex > 0) {
    result.previousSections = extractSectionContexts(
      sections,
      0,
      currentSectionIndex,
      sectionSummaries,
      scribomateBookData,
      bookSections  // Pass bookSections to extract summaries for ALL previous sections
    );

    // For the immediately previous section, also extract the full draft
    // This enables seamless transitions between consecutive sections
    if (result.previousSections.length > 0 && bookSections) {
      const lastPrevSection = result.previousSections[result.previousSections.length - 1];
      const lastPrevIndex = currentSectionIndex - 1;

      if (bookSections[lastPrevIndex]) {
        const bookSection = bookSections[lastPrevIndex];
        // Priority: rewrite > selectedDraft
        const content = bookSection.rewrite?.content || bookSection.selectedDraft?.content;
        if (content) {
          lastPrevSection.fullDraft = content;
        }
      }
    }
  }

  // Extract next sections
  if (sections && typeof currentSectionIndex === 'number') {
    const nextStartIndex = currentSectionIndex + 1;
    result.nextSections = extractSectionContexts(
      sections,
      nextStartIndex,
      3,
      sectionSummaries,
      scribomateBookData,
      bookSections  // Also pass to next sections (in case they have summaries from previews)
    );
  }

  // Extract current section data
  if (sections && typeof currentSectionIndex === 'number') {
    const currentSection = sections[currentSectionIndex];
    if (currentSection) {
      result.sectionData = {
        sectionNr: currentSectionIndex + 1,
        name: currentSection.name || 'Unbekannt',
        description: currentSection.description || 'Keine Beschreibung'
      };
    }
  }

  // Pass through the full scribomateBookData if it exists
  if (scribomateBookData) {
    result.scribomateBookData = scribomateBookData;
  }

  return result;
}
