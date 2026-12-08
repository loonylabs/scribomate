/**
 * CreateSectionRewriteUseCase
 *
 * Rewrites section drafts with focus on specific critique categories.
 * Extends SectionCreatorBaseUseCase for common patterns.
 */
import { SectionCreatorBaseUseCase, BaseSectionCreatorRequest, Locale } from './section-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { SectionDraft, CritiqueCategoryResult } from '@/shared/types/wizard.types';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { rewriteSchema } from '@/lib/ai/schemas';
import { type UseCase } from '@/shared/config/usecase.config';

/**
 * Request interface for rewrite creation
 */
export interface CreateSectionRewriteRequest extends BaseSectionCreatorRequest {
  draft?: SectionDraft;
  selectedCategory?: CritiqueCategoryResult;
  userPrompt?: string;
  styleGuide?: {
    writingStyle?: string;
    targetLength?: number;
    focusAreas?: string[];
  };
}

/**
 * Result interface for rewrite creation
 */
export interface CreateSectionRewriteResult extends BaseAIResult {
  draft: SectionDraft;
  metadata?: {
    originalLength: number;
    rewrittenLength: number;
    focusCategory?: string;
    categoryScore?: number;
  };
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class CreateSectionRewriteUseCase extends SectionCreatorBaseUseCase<
  CreateSectionRewriteRequest,
  CreateSectionRewriteResult
> {
  readonly useCase: UseCase = 'generate-rewrite';

  /** EntityTransformer for rewrite schema */
  private readonly transformer = new EntityTransformer<SectionDraft>(rewriteSchema);

  protected getEntityName(): string {
    return 'rewrite';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Lektor. Überarbeite Texte gezielt im JSON-Format.'
      : 'You are an editor. Revise texts with focus in JSON format.';
  }

  /**
   * Format context using BookContextRequestParser via base class
   * Rewrite optimizes tokens by removing current section from context
   */
  protected formatContext(_request: CreateSectionRewriteRequest): string {

    // Clean draft - remove content field to avoid redundancy
    // Content is already shown separately in template's ORIGINAL-TEXT block
    const cleanDraft = this.currentRequest?.draft ? {
      id: this.currentRequest.draft.id,
      title: this.currentRequest.draft.title,
      basedOnSuggestion: this.currentRequest.draft.basedOnSuggestion,
      approach: this.currentRequest.draft.approach,
    } : undefined;

    // Token optimization: Remove current section from context
    let requestWithFilteredContext = this.currentRequest!;
    const currentSectionIndex = (this.currentRequest as any)?.currentSectionIndex;
    const scribomateBookData = (this.currentRequest as any)?.scribomateBookData;

    if (scribomateBookData?.book?.sections && typeof currentSectionIndex === 'number') {
      requestWithFilteredContext = {
        ...this.currentRequest!,
        scribomateBookData: {
          ...scribomateBookData,
          book: {
            ...scribomateBookData.book,
            sections: scribomateBookData.book.sections.filter((_: any, idx: number) => idx !== currentSectionIndex)
          }
        }
      } as CreateSectionRewriteRequest;
    }

    // Use base class helper to inject CLEAN draft into bookContext
    const enrichedRequest = this.enrichRequestWithWizardContext(
      requestWithFilteredContext,
      { draft: cleanDraft, feedback: undefined }
    );

    if (!enrichedRequest.prompt.bookContext.currentDraft) {
      logger.warn('Rewrite requested without valid draft content', {
        context: this.constructor.name,
        metadata: {
          hasDraft: !!this.currentRequest?.draft,
          hasContent: !!this.currentRequest?.draft?.content
        }
      });
    }

    if (!this.currentRequest?.selectedCategory) {
      logger.warn('Rewrite requested without selected category (using legacy mode)', {
        context: this.constructor.name
      });
    }

    return this.contextParser.parseRequestForUseCase(
      enrichedRequest,
      'CreateSectionRewriteUseCase'
    );
  }

  /**
   * Parse AI response and create result
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSectionRewriteResult {
    let rewriteData: any = {};
    let draft: SectionDraft;

    try {
      rewriteData = JSON.parse(content);

      // Support both flat structure (schema-compliant) and wrapped structure (legacy)
      // Schema defines: { title, content, approach, modifiedSentences }
      // Legacy format: { draft: { title, content, ... } }
      const data = rewriteData.draft || rewriteData;

      // Validate that we have the required content field
      if (!data.content) {
        throw new Error('Response does not contain valid content field');
      }

      const isDE = this._currentLocale === 'de';
      draft = {
        id: data.id || this.currentRequest?.draft?.id || `draft_${Date.now()}`,
        title: data.title || this.currentRequest?.draft?.title || (isDE ? 'Überarbeiteter Titel' : 'Revised Title'),
        content: data.content,
        basedOnSuggestion: data.basedOnSuggestion || this.currentRequest?.draft?.basedOnSuggestion,
        approach: data.approach || this.currentRequest?.draft?.approach || 'balanced',
        generatedAt: data.generatedAt || new Date().toISOString(),
        focusCategory: data.focusCategory || this.currentRequest?.selectedCategory?.category,
        modifiedSentences: this.parseModifiedSentences(data.modifiedSentences)
      };

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to parse rewrite response — will retry if configured', {
        context: this.constructor.name,
        error: errorMsg,
        metadata: { content: content.substring(0, 200) }
      });

      // Signal parse failure to the retry loop (don't throw — preserves token data)
      this._lastParseError = `Rewrite generation failed to parse LLM response: ${errorMsg}`;

      // Return shell result — retry loop will detect _lastParseError and discard this
      return {
        generatedContent: content,
        draft: {
          id: this.currentRequest?.draft?.id || `shell_draft_${Date.now()}`,
          title: '',
          content: '',
          approach: 'balanced',
          generatedAt: new Date().toISOString()
        },
        model: this.modelConfig.name,
        usedPrompt,
        thinking,
        metadata: {
          originalLength: 0,
          rewrittenLength: 0,
        },
      };
    }

    const originalLength = this.currentRequest?.draft?.content?.length || 0;
    const rewrittenLength = draft.content?.length || 0;
    const selectedCategory = this.currentRequest?.selectedCategory;

    return {
      generatedContent: content,
      draft,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
      metadata: {
        originalLength,
        rewrittenLength,
        focusCategory: selectedCategory?.category,
        categoryScore: selectedCategory?.score
      },
    };
  }

  /**
   * Parse modified sentences with validation
   */
  private parseModifiedSentences(sentences: any): string[] | undefined {
    if (!Array.isArray(sentences)) return undefined;

    const validSentences = sentences
      .filter((s: unknown): s is string => typeof s === 'string')
      .map((s: string) => s.trim())
      .filter((s: string) => {
        if (!s.includes(' --> ')) return false;
        const parts = s.split(' --> ');
        return parts.length === 2 && parts[0].trim().length > 0 && parts[1].trim().length > 0;
      });

    return validSentences.length > 0 ? validSentences : undefined;
  }

}

export const createSectionRewriteUseCase = new CreateSectionRewriteUseCase();
