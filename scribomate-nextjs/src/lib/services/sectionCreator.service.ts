// src/lib/services/sectionCreator.service.ts
/**
 * Section Creator API service for wizard operations (beats, drafts, critique, rewrite, summary)
 *
 * @since Entity Schema Refactoring:
 * - This service handles AI generation operations only
 * - Section storage is handled by SectionContext (uses cnt_book_sections table)
 * - Added worldId to requests for future RAG context
 * - The caller (useSectionCreator/useWizardOperations) saves results to database
 */

import { API_ENDPOINTS } from '@/config/api.endpoints';
import { logger } from '@/lib/logging';
import { postViaJobPipeline } from './runLLMJob';

/**
 * R42 / lj06 — Routes Section Wizard calls through the LLMJobOrchestrator
 * pipeline (initiate + poll).
 *
 * Returns a shape compatible with `apiClient.post` so callsites stay unchanged:
 *   { success: true, data: { ...payload, quotaInfo? }, quotaInfo? }
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function wizardPost<TData = any>(
  legacyEndpoint: string,
  request: unknown
): Promise<{
  success: true;
  data: TData;
  quotaInfo?: { creditsUsed?: number; costDollars?: number };
}> {
  const { data, quotaInfo } = await postViaJobPipeline<Record<string, unknown>>(
    `${legacyEndpoint}/initiate`,
    request,
    { context: `sectionWizard${legacyEndpoint}` }
  );
  return {
    success: true,
    data: { ...data, quotaInfo } as unknown as TData,
    quotaInfo,
  };
}
import type { TemperaturePreset, ReasoningEffort } from '@/shared/types/model-config.types';
import type {
  ScribomateBookData,
  BeatSuggestion,
  SectionBeat,
  SectionDraft,
  CritiqueCategoryResult,
  SectionSummary,
  Section,
  Character,
  BookSection,
} from '@/types/ScribomateBookData';

// Re-export types for convenience
export type {
  BeatSuggestion,
  SectionBeat,
  SectionDraft,
  CritiqueCategoryResult,
  SectionSummary,
};

// QuotaInfo interface for credit tracking
export interface QuotaInfo {
  creditsUsed?: number;
  creditsRemaining?: number;
  costDollars?: number;
  inputTokens?: number;
  outputTokens?: number;
}

// Base response structure
interface BaseResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  quotaInfo?: QuotaInfo;
}

// Backend response structures (internal - what the API returns)
interface BeatsResponseData {
  suggestions: BeatSuggestion[];
  quotaInfo?: QuotaInfo;
}

interface DraftsResponseData {
  draft: SectionDraft;
  quotaInfo?: QuotaInfo;
}

interface CritiqueResponseData {
  categories: CritiqueCategoryResult[];
  draftId: string;
  metadata?: {
    draftLength?: number;
    averageScore?: number;
    lowestScore?: number;
    categoryScores?: Record<string, number>;
  };
  quotaInfo?: QuotaInfo;
}

interface RewriteResponseData {
  draft: SectionDraft;
  quotaInfo?: QuotaInfo;
}

/**
 * API response structure for summary endpoint.
 * Uses schema keys (pageTitle, characters, etc.) as defined in summary.schema.ts
 */
interface SummaryResponseData {
  summaries: Array<{
    pageTitle?: string;
    characters?: string[];
    locations?: string[];
    timeframe?: string;
    plotProgression?: string;
    newInformation?: string;
    importantDetails?: string;
    continuityNotes?: string;
    mood?: string;
    specificDetails?: string[];
    openQuestions?: string[];
    endState?: string;
  }>;
  quotaInfo?: QuotaInfo;
}

// Request interfaces
interface BaseRequest {
  scribomateBookData: ScribomateBookData & { bookId?: string };
  model: string;
  temperaturePreset?: TemperaturePreset;  // AI temperature preset ('balanced', 'creative', 'wild')
  reasoningEffort?: ReasoningEffort;  // AI reasoning/thinking strength
  userInstruction: string;
  currentSectionIndex: number;
  bookLanguage: 'de' | 'en';  // Book language for localized AI responses
}

interface BeatsRequest extends BaseRequest {
  pagesPerSection?: number;
  sections?: Section[];
  sectionSummaries?: SectionSummary[];
  characters?: Character[];  // Characters from WorldContext (cnt_entities)
  bookSections?: BookSection[];  // BookSections from SectionContext (cnt_book_sections) for previous section content
}

interface DraftsRequest extends BaseRequest {
  beat: SectionBeat;
  draftCount?: number;
  characters?: Character[];  // Characters from WorldContext (cnt_entities)
  bookSections?: BookSection[];  // BookSections from SectionContext (cnt_book_sections) for previous section content
}

interface CritiqueRequest extends BaseRequest {
  draft: {
    content: string;
    title: string;
    approach?: string;
  };
  userPrompt?: string;
  // Entity Schema Refactoring: Context fields for full book context injection
  characters?: Character[];      // Characters from WorldContext (cnt_entities)
  bookSections?: BookSection[];  // BookSections from SectionContext for previous section content
  sections?: Section[];          // Sections with name/description
}

interface RewriteRequest extends BaseRequest {
  draft: SectionDraft;
  reflectionFeedback: {
    category: string;
    originalText: string;
    improvedText: string;
    reasoning: string;
  };
  // Entity Schema Refactoring: Context fields for full book context injection
  characters?: Character[];      // Characters from WorldContext (cnt_entities)
  bookSections?: BookSection[];  // BookSections from SectionContext for previous section content
  sections?: Section[];          // Sections with name/description
}

interface FocusedRewriteRequest extends BaseRequest {
  draft: SectionDraft;
  selectedCategory: CritiqueCategoryResult;
  userPrompt?: string;
  // Entity Schema Refactoring: Context fields for full book context injection
  characters?: Character[];      // Characters from WorldContext (cnt_entities)
  bookSections?: BookSection[];  // BookSections from SectionContext for previous section content
  sections?: Section[];          // Sections with name/description
}

interface SummaryRequest extends BaseRequest {
  sectionText: string;
  sectionData?: {
    sectionName?: string;
  };
  // Entity Schema Refactoring: Sections from SectionContext (database-backed)
  sections?: Section[];
  // BookSections contain pipeline data (drafts, rewrites, summaries) for previous sections
  bookSections?: BookSection[];
  // Characters from WorldContext for context
  characters?: Character[];
}

// Result types - aligned with Book Creator's GenerationResult pattern
export interface BeatsResult {
  suggestions: BeatSuggestion[];
  quotaInfo?: QuotaInfo;
}

export interface DraftsResult {
  drafts: SectionDraft[];
  quotaInfo?: QuotaInfo;
}

export interface CritiqueResult {
  categories: CritiqueCategoryResult[];
  draftId: string;
  metadata?: {
    averageScore: number;
    lowestScore: number;
  };
  quotaInfo?: QuotaInfo;
}

export interface RewriteResult {
  draft: SectionDraft;
  quotaInfo?: QuotaInfo;
}

export interface SummaryResult {
  summary: SectionSummary;
  quotaInfo?: QuotaInfo;
}

// Fallback data for error cases
const FALLBACK_BEATS: BeatSuggestion[] = [
  {
    id: 'fallback-beat-1',
    title: 'Charakterfokussierte Variante',
    description: 'Fokus auf innere Entwicklung und Emotionen',
    beat: {
      id: 'beat-char-1',
      goal: 'Charakterentwicklung zeigen',
      conflict: 'Innerer Konflikt',
      turn: 'Erkenntnis',
      contentBullets: [
        'Protagonist reflektiert über Situation',
        'Entscheidung trifft auf Widerstand',
        'Emotionale Wendung',
        'Neuer Entschluss formt sich'
      ],
    },
  },
  {
    id: 'fallback-beat-2',
    title: 'Handlungsfokussierte Variante',
    description: 'Fokus auf aktive Handlung und Spannung',
    beat: {
      id: 'beat-action-1',
      goal: 'Handlung vorantreiben',
      conflict: 'Externes Hindernis',
      turn: 'Überraschende Entwicklung',
      contentBullets: [
        'Konfrontation beginnt',
        'Hindernisse türmen sich',
        'Protagonist handelt',
        'Unerwartete Konsequenzen'
      ],
    },
  },
  {
    id: 'fallback-beat-3',
    title: 'Atmosphärische Variante',
    description: 'Fokus auf Stimmung und Setting',
    beat: {
      id: 'beat-atmo-1',
      goal: 'Atmosphäre aufbauen',
      conflict: 'Spannungsaufbau',
      turn: 'Stimmungswechsel',
      contentBullets: [
        'Setting wird etabliert',
        'Stimmung verdichtet sich',
        'Details erzeugen Spannung',
        'Atmosphäre kippt'
      ],
    },
  },
];

const FALLBACK_CRITIQUE_CATEGORIES: CritiqueCategoryResult[] = [
  {
    id: 'fallback-cat-1',
    category: 'wordVariety',
    categoryLabel: 'Wortvielfalt',
    score: 5,
    issues: ['Analyse konnte nicht durchgeführt werden'],
    examples: [],
    explanation: 'Die Analyse der Wortvielfalt war nicht möglich.',
    suggestions: ['Bitte erneut versuchen'],
    analyzedAt: new Date().toISOString(),
  },
  {
    id: 'fallback-cat-2',
    category: 'sentenceStructure',
    categoryLabel: 'Satzstruktur',
    score: 5,
    issues: ['Analyse konnte nicht durchgeführt werden'],
    examples: [],
    explanation: 'Die Analyse der Satzstruktur war nicht möglich.',
    suggestions: ['Bitte erneut versuchen'],
    analyzedAt: new Date().toISOString(),
  },
  {
    id: 'fallback-cat-3',
    category: 'logicFlow',
    categoryLabel: 'Logikfluss',
    score: 5,
    issues: ['Analyse konnte nicht durchgeführt werden'],
    examples: [],
    explanation: 'Die Analyse des Logikflusses war nicht möglich.',
    suggestions: ['Bitte erneut versuchen'],
    analyzedAt: new Date().toISOString(),
  },
  {
    id: 'fallback-cat-4',
    category: 'transitions',
    categoryLabel: 'Übergänge',
    score: 5,
    issues: ['Analyse konnte nicht durchgeführt werden'],
    examples: [],
    explanation: 'Die Analyse der Übergänge war nicht möglich.',
    suggestions: ['Bitte erneut versuchen'],
    analyzedAt: new Date().toISOString(),
  },
  {
    id: 'fallback-cat-5',
    category: 'characterConsistency',
    categoryLabel: 'Charakterkonsistenz',
    score: 5,
    issues: ['Analyse konnte nicht durchgeführt werden'],
    examples: [],
    explanation: 'Die Analyse der Charakterkonsistenz war nicht möglich.',
    suggestions: ['Bitte erneut versuchen'],
    analyzedAt: new Date().toISOString(),
  },
];

/**
 * Section Creator API Service
 * Handles all Section Wizard API calls
 */
class SectionCreatorService {
  /**
   * Generate beat suggestions for a section
   *
   * @since Entity Schema Refactoring:
   * - characters parameter added (from WorldContext/cnt_entities)
   * - scribomateBookData.book.characters is now empty, characters come from DB
   */
  async generateBeats(
    scribomateBookData: ScribomateBookData,
    currentSectionIndex: number,
    userInstruction: string,
    model: string,
    bookLanguage: 'de' | 'en' = 'de',
    pagesPerSection: number = 1,
    sections?: Section[],
    sectionSummaries?: SectionSummary[],
    bookId?: string,
    characters?: Character[],
    bookSections?: BookSection[],
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort
  ): Promise<BeatsResult> {
    try {
      const request: BeatsRequest = {
        scribomateBookData: { ...scribomateBookData, bookId },
        currentSectionIndex,
        userInstruction,
        model,
        temperaturePreset,
        reasoningEffort,
        bookLanguage,
        pagesPerSection,
        sections,
        sectionSummaries,
        characters,  // Pass characters from WorldContext
        bookSections,  // Pass BookSections for previous section content
      };

      const response = await wizardPost<BeatsResponseData>(
        API_ENDPOINTS.SECTION_WIZARD_BEATS,
        request
      );

      if (!response.success || !response.data?.suggestions) {
        logger.warn('Beats API returned unsuccessful, using fallback', { context: 'SectionCreatorService' });
        return { suggestions: FALLBACK_BEATS };
      }

      return {
        suggestions: response.data.suggestions,
        quotaInfo: response.data.quotaInfo || response.quotaInfo,
      };
    } catch (error) {
      logger.error('Error generating beats', { context: 'SectionCreatorService', error: String(error) });
      return { suggestions: FALLBACK_BEATS };
    }
  }

  /**
   * Generate draft variations based on selected beat
   *
   * @since Entity Schema Refactoring:
   * - characters parameter added (from WorldContext/cnt_entities)
   * - scribomateBookData.book.characters is now empty, characters come from DB
   */
  async generateDrafts(
    scribomateBookData: ScribomateBookData,
    currentSectionIndex: number,
    beat: SectionBeat,
    userInstruction: string,
    model: string,
    bookLanguage: 'de' | 'en' = 'de',
    draftCount: number = 2,
    bookId?: string,
    characters?: Character[],
    bookSections?: BookSection[],
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort
  ): Promise<DraftsResult> {
    try {
      const request: DraftsRequest = {
        scribomateBookData: { ...scribomateBookData, bookId },
        currentSectionIndex,
        beat,
        userInstruction,
        model,
        temperaturePreset,
        reasoningEffort,
        bookLanguage,
        draftCount,
        characters,  // Pass characters from WorldContext
        bookSections,  // Pass BookSections for previous section content
      };

      const response = await wizardPost<DraftsResponseData>(
        API_ENDPOINTS.SECTION_WIZARD_DRAFTS,
        request
      );

      if (!response.success || !response.data?.draft) {
        logger.warn('Drafts API returned unsuccessful', { context: 'SectionCreatorService' });
        throw new Error('Failed to generate drafts');
      }

      // Backend returns single draft, but UI expects array
      return {
        drafts: [response.data.draft],
        quotaInfo: response.data.quotaInfo || response.quotaInfo,
      };
    } catch (error) {
      logger.error('Error generating drafts', { context: 'SectionCreatorService', error: String(error) });
      throw error;
    }
  }

  /**
   * Critique a draft and get category-based analysis
   *
   * @since Entity Schema Refactoring:
   * - characters parameter added (from WorldContext/cnt_entities)
   * - bookSections parameter added (from SectionContext for previous section content)
   * - sections parameter added (for section metadata)
   */
  async critiqueDraft(
    scribomateBookData: ScribomateBookData,
    currentSectionIndex: number,
    draft: { content: string; title: string; approach?: string },
    userInstruction: string,
    model: string,
    bookLanguage: 'de' | 'en' = 'de',
    userPrompt?: string,
    bookId?: string,
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort,
    characters?: Character[],
    bookSections?: BookSection[],
    sections?: Section[]
  ): Promise<CritiqueResult> {
    try {
      const request: CritiqueRequest = {
        scribomateBookData: { ...scribomateBookData, bookId },
        currentSectionIndex,
        draft,
        userInstruction,
        model,
        temperaturePreset,
        reasoningEffort,
        bookLanguage,
        userPrompt,
        characters,      // Pass characters from WorldContext
        bookSections,    // Pass BookSections for previous section content
        sections,        // Pass sections for section metadata
      };

      logger.debug('Critiquing draft for section', { context: 'SectionCreatorService', metadata: { currentSectionIndex } });

      const response = await wizardPost<CritiqueResponseData>(
        API_ENDPOINTS.SECTION_WIZARD_CRITIQUE,
        request
      );

      if (!response.success || !response.data?.categories) {
        logger.warn('Critique API returned unsuccessful, using fallback', { context: 'SectionCreatorService' });
        return {
          categories: FALLBACK_CRITIQUE_CATEGORIES,
          draftId: draft.title,
        };
      }

      return {
        categories: response.data.categories,
        draftId: response.data.draftId,
        metadata: response.data.metadata ? {
          averageScore: response.data.metadata.averageScore || 0,
          lowestScore: response.data.metadata.lowestScore || 0,
        } : undefined,
        quotaInfo: response.data.quotaInfo || response.quotaInfo,
      };
    } catch (error) {
      logger.error('Error critiquing draft', { context: 'SectionCreatorService', error: String(error) });
      return {
        categories: FALLBACK_CRITIQUE_CATEGORIES,
        draftId: draft.title,
      };
    }
  }

  /**
   * Rewrite draft based on reflection feedback
   *
   * @since Entity Schema Refactoring:
   * - characters parameter added (from WorldContext/cnt_entities)
   * - bookSections parameter added (from SectionContext for previous section content)
   * - sections parameter added (for section metadata)
   */
  async rewriteDraft(
    scribomateBookData: ScribomateBookData,
    currentSectionIndex: number,
    draft: SectionDraft,
    reflectionFeedback: {
      category: string;
      originalText: string;
      improvedText: string;
      reasoning: string;
    },
    userInstruction: string,
    model: string,
    bookLanguage: 'de' | 'en' = 'de',
    bookId?: string,
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort,
    characters?: Character[],
    bookSections?: BookSection[],
    sections?: Section[]
  ): Promise<RewriteResult> {
    try {
      const request: RewriteRequest = {
        scribomateBookData: { ...scribomateBookData, bookId },
        currentSectionIndex,
        draft,
        reflectionFeedback,
        userInstruction,
        model,
        temperaturePreset,
        reasoningEffort,
        bookLanguage,
        characters,      // Pass characters from WorldContext
        bookSections,    // Pass BookSections for previous section content
        sections,        // Pass sections for section metadata
      };

      logger.debug('Rewriting draft for section', { context: 'SectionCreatorService', metadata: { currentSectionIndex } });

      const response = await wizardPost<RewriteResponseData>(
        API_ENDPOINTS.SECTION_WIZARD_REWRITE,
        request
      );

      if (!response.success || !response.data?.draft) {
        logger.warn('Rewrite API returned unsuccessful', { context: 'SectionCreatorService' });
        return { draft };
      }

      return {
        draft: response.data.draft,
        quotaInfo: response.data.quotaInfo || response.quotaInfo,
      };
    } catch (error) {
      logger.error('Error rewriting draft', { context: 'SectionCreatorService', error: String(error) });
      return { draft };
    }
  }

  /**
   * Focused rewrite targeting a specific critique category
   *
   * @since Entity Schema Refactoring:
   * - characters parameter added (from WorldContext/cnt_entities)
   * - bookSections parameter added (from SectionContext for previous section content)
   * - sections parameter added (for section metadata)
   */
  async rewriteFocused(
    scribomateBookData: ScribomateBookData,
    currentSectionIndex: number,
    draft: SectionDraft,
    selectedCategory: CritiqueCategoryResult,
    userInstruction: string,
    model: string,
    bookLanguage: 'de' | 'en' = 'de',
    userPrompt?: string,
    bookId?: string,
    temperaturePreset?: TemperaturePreset,
    reasoningEffort?: ReasoningEffort,
    characters?: Character[],
    bookSections?: BookSection[],
    sections?: Section[]
  ): Promise<RewriteResult> {
    try {
      const request: FocusedRewriteRequest = {
        scribomateBookData: { ...scribomateBookData, bookId },
        currentSectionIndex,
        draft,
        selectedCategory,
        userInstruction,
        model,
        temperaturePreset,
        reasoningEffort,
        bookLanguage,
        userPrompt,
        characters,      // Pass characters from WorldContext
        bookSections,    // Pass BookSections for previous section content
        sections,        // Pass sections for section metadata
      };

      logger.debug('Focused rewrite for category', { context: 'SectionCreatorService', metadata: { category: selectedCategory.category } });

      const response = await wizardPost<RewriteResponseData>(
        API_ENDPOINTS.SECTION_WIZARD_REWRITE_FOCUSED,
        request
      );

      if (!response.success || !response.data?.draft) {
        logger.warn('Focused rewrite API returned unsuccessful', { context: 'SectionCreatorService' });
        return { draft };
      }

      return {
        draft: response.data.draft,
        quotaInfo: response.data.quotaInfo || response.quotaInfo,
      };
    } catch (error) {
      logger.error('Error in focused rewrite', { context: 'SectionCreatorService', error: String(error) });
      return { draft };
    }
  }

  /**
   * Generate summary for a section
   *
   * @param options.sections - Sections from SectionContext (database-backed, cnt_book_sections)
   * @param options.bookSections - BookSections with pipeline data for previous section content
   * @param options.characters - Characters from WorldContext (database-backed, cnt_entities)
   */
  async generateSummary(
    scribomateBookData: ScribomateBookData,
    currentSectionIndex: number,
    sectionText: string,
    userInstruction: string,
    model: string,
    bookLanguage: 'de' | 'en' = 'de',
    sectionData?: { sectionName?: string },
    bookId?: string,
    options?: {
      sections?: Section[];
      bookSections?: BookSection[];
      characters?: Character[];
      temperaturePreset?: TemperaturePreset;
      reasoningEffort?: ReasoningEffort;
    }
  ): Promise<SummaryResult> {
    try {
      const request: SummaryRequest = {
        scribomateBookData: { ...scribomateBookData, bookId },
        currentSectionIndex,
        sectionText,
        userInstruction,
        model,
        temperaturePreset: options?.temperaturePreset,
        reasoningEffort: options?.reasoningEffort,
        bookLanguage,
        sectionData,
        // Entity Schema Refactoring: Include database-backed data
        sections: options?.sections,
        bookSections: options?.bookSections,
        characters: options?.characters,
      };

      logger.debug('Generating summary for section', { context: 'SectionCreatorService', metadata: { currentSectionIndex } });

      const response = await wizardPost<SummaryResponseData>(
        API_ENDPOINTS.SECTION_WIZARD_SUMMARY,
        request
      );

      if (!response.success || !response.data?.summaries?.length) {
        logger.warn('Summary API returned unsuccessful', { context: 'SectionCreatorService' });
        throw new Error('Failed to generate summary');
      }

      // Parse API response into SectionSummary format
      // API now returns keys matching the schema: pageTitle, characters, locations, etc.
      const apiSummary = response.data.summaries[0];
      const summary: SectionSummary = {
        sectionId: `section-${currentSectionIndex}`,
        sectionName: sectionData?.sectionName || apiSummary.pageTitle || `Section ${currentSectionIndex + 1}`,
        sectionNr: currentSectionIndex + 1,
        hasData: true,
        pageTitle: apiSummary.pageTitle,
        characters: apiSummary.characters || [],
        locations: apiSummary.locations || [],
        timeframe: apiSummary.timeframe,
        plotProgression: apiSummary.plotProgression,
        newInformation: apiSummary.newInformation,
        importantDetails: apiSummary.importantDetails,
        mood: apiSummary.mood,
        continuityNotes: apiSummary.continuityNotes,
        specificDetails: apiSummary.specificDetails || [],
        openQuestions: apiSummary.openQuestions || [],
        endState: apiSummary.endState,
      };

      return {
        summary,
        quotaInfo: response.data.quotaInfo || response.quotaInfo,
      };
    } catch (error) {
      logger.error('Error generating summary', { context: 'SectionCreatorService', error: String(error) });
      throw error;
    }
  }
}

// Export singleton instance
export const sectionCreatorService = new SectionCreatorService();
