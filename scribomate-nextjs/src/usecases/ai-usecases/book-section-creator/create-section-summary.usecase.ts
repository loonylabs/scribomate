/**
 * CreateSectionSummaryUseCase
 *
 * Generates comprehensive summaries for polished sections.
 * Extends SectionCreatorBaseUseCase for common patterns.
 */
import { SectionCreatorBaseUseCase, BaseSectionCreatorRequest, Locale } from './section-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { PolishedPage } from '@/shared/types/wizard.types';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { summarySchema } from '@/lib/ai/schemas';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Request interface for summary creation
 */
export interface CreateSectionSummaryRequest extends BaseSectionCreatorRequest {
  currentSectionIndex: number;
  sectionText: string;
  sectionId?: string;
  sectionData?: any;
  // Entity Schema Refactoring: Database-backed data
  sections?: any[];       // Sections with name/description from SectionContext
  bookSections?: any[];   // BookSections with pipeline data (drafts, rewrites, summaries)
  characters?: any[];     // Characters from WorldContext
}

/**
 * Summary details structure
 * Uses English internal keys matching the schema (summary.schema.ts)
 *
 * Note: The schema uses the same llmKeys for DE and EN,
 * so the LLM response keys match the internal keys directly.
 */
export interface SectionSummaryDetails {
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
}

/**
 * Result interface for summary creation
 */
export interface CreateSectionSummaryResult extends BaseAIResult {
  generatedContent: string;
  summaries: SectionSummaryDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class CreateSectionSummaryUseCase extends SectionCreatorBaseUseCase<
  CreateSectionSummaryRequest,
  CreateSectionSummaryResult
> {
  readonly useCase: UseCase = 'generate-summary';

  /** EntityTransformer for summary schema */
  private readonly transformer = new EntityTransformer<SectionSummaryDetails>(summarySchema);

  protected getEntityName(): string {
    return 'summary';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Zusammenfassungen. Erstelle detaillierte Abschnitts-Zusammenfassungen im JSON-Format.'
      : 'You are a summary expert. Create detailed section summaries in JSON format.';
  }

  /**
   * Format context using BookContextRequestParser via base class
   */
  protected formatContext(_request: CreateSectionSummaryRequest): string {
    const request = this.currentRequest!;
    const sectionText = request.sectionText || '';
    const sectionId = request.sectionId || '';
    const sectionData = request.sectionData || {};
    const scribomateBookData = request.scribomateBookData;

    // Build polished page object from section text
    const polish: PolishedPage = {
      id: 'polished_' + (sectionId || Date.now()),
      title: sectionData.sectionName || 'Section',
      content: sectionText,
      basedOnDraft: 'draft_' + (sectionId || 'unknown'),
      polishedAt: new Date().toISOString()
    };

    // Build enriched request with canonical structure
    // Note: polish, sectionData, and currentSectionIndex must be at top level
    // for proper extraction by data-extractor.ts
    const enrichedRequest: Record<string, unknown> = {
      scribomateBookData,
      currentSectionIndex: request.currentSectionIndex,
      // Top-level fields for data-extractor compatibility
      polish,
      sectionData,
      // Entity Schema Refactoring: Database-backed data
      sections: request.sections,          // Sections with name/description
      bookSections: request.bookSections,  // BookSections with pipeline data (drafts, rewrites, summaries)
      characters: request.characters,      // Characters from WorldContext
      prompt: {
        bookContext: {
          currentPolish: polish,
          sectionData
        }
      }
    };

    // Feature flag: Remove book context if disabled
    if (process.env.DISABLE_BOOK_CONTEXT === 'true') {
      enrichedRequest.scribomateBookData = undefined;
    }

    if (!sectionText) {
      logger.warn('Summary requested without valid section text', {
        context: this.constructor.name,
        metadata: { hasSectionText: !!sectionText, sectionTextLength: sectionText.length }
      });
    }

    return this.contextParser.parseRequestForUseCase(
      enrichedRequest,
      'CreateSectionSummaryUseCase'
    );
  }

  /**
   * Parse AI response and create result.
   * The LLM response uses the same keys as our internal interface
   * (pageTitle, characters, locations, etc.) so we can parse directly.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSectionSummaryResult {
    let summaries: SectionSummaryDetails[] = [];

    try {
      const rawSummary = JSON.parse(content);

      // Transform using EntityTransformer for consistency
      // Since schema uses same keys for DE/EN, this mainly validates structure
      const summary = this.transformer.fromLLM(rawSummary, this._currentLocale) as SectionSummaryDetails;

      // Ensure arrays are present (defensive)
      summary.characters = summary.characters || [];
      summary.locations = summary.locations || [];
      summary.specificDetails = summary.specificDetails || [];
      summary.openQuestions = summary.openQuestions || [];

      summaries = [summary];

      logger.debug('Summary parsed successfully', {
        context: this.constructor.name,
        metadata: {
          hasPageTitle: !!summary.pageTitle,
          characterCount: summary.characters.length,
          locationCount: summary.locations.length,
        }
      });
    } catch (error) {
      logger.error('Parsing Section Summary JSON failed', {
        context: this.constructor.name,
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { content }
      });
    }

    return {
      generatedContent: content,
      summaries,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createSectionSummaryUseCase = new CreateSectionSummaryUseCase();
