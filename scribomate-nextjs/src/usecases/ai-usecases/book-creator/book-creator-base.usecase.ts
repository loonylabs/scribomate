/**
 * BookCreatorBaseUseCase
 *
 * Base class for all Book Creator use cases (Genre, Character, Setting, Plot, etc.).
 * Extends EntityCreatorBaseUseCase with Book Creator specific patterns.
 *
 * Hierarchy:
 * ScribomateBaseAIUseCase
 *   ↓
 * EntityCreatorBaseUseCase (shared patterns)
 *   ↓
 * BookCreatorBaseUseCase (THIS - Book Creator specific)
 *   ↓
 * Concrete use cases (Genre, Character, Setting, Plot, Narrative, Audience, Section, BookTitle)
 *
 * Book Creator Specifics:
 * - String prompts enriched with book context
 * - buildEnrichedPrompt() adds book context to user instruction
 * - Uses BookContextRequestParser.extractContextData() and formatBookContext()
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import { BookContextRequestParser } from '@/shared/utils/request-parser/BookContextRequestParser';
import { ContextMetadataExtractor } from '@/lib/ai/services/context-metadata-extractor';
import { BookContextMetadata } from '@/lib/ai/prompts/types';
import { PromptBuilderService } from '@/lib/ai/services/prompt-builder.service';
import { BOOK_CREATOR_EXEC_CONFIG, type BookCreatorUseCase } from '@/shared/config/usecase.config.book-creator';
import type { SimpleTier } from '@/shared/types/model-config.types';
import type { UseCase } from '@/shared/config/model-availability.config';

/**
 * Minimum length for book context to be considered meaningful.
 * Shorter contexts are likely just formatting artifacts.
 */
const MIN_BOOK_CONTEXT_LENGTH = 20;

/**
 * Base request interface for all Book Creator use cases.
 * Book Creator uses string prompts that get enriched with book context.
 */
export interface BaseBookCreatorRequest extends BaseEntityCreatorRequest {
  prompt: string;
}

/**
 * Abstract base class for Book Creator use cases.
 *
 * Subclasses must implement:
 * - getEntityName(): The prompt entity name ('genre', 'character', etc.)
 * - createResult(): Use-case specific response parsing
 * - getFallbackSystemMessage(): Locale-aware fallback system message
 */
export abstract class BookCreatorBaseUseCase<
  TRequest extends BaseBookCreatorRequest,
  TResult extends BaseAIResult
> extends EntityCreatorBaseUseCase<TRequest, TResult> {

  /**
   * Override execute to enrich prompt with book context.
   * This pattern is shared across ALL Book Creator use cases.
   *
   * Note: We set _currentLocale and currentRequest here before calling
   * buildEnrichedPrompt(), even though parent.execute() will set them again.
   * This is intentional - buildEnrichedPrompt() needs these values before
   * the parent chain is called.
   */
  public override async execute(request: TRequest): Promise<TResult> {
    // Set locale/request early - needed by buildEnrichedPrompt() below
    this._currentLocale = request.bookLanguage || 'de';
    this.currentRequest = request;

    // Build enriched prompt with book context
    const enrichedPrompt = this.buildEnrichedPrompt(request);

    // Execute with enriched prompt (parent will set locale/request again - harmless)
    return super.execute({ ...request, prompt: enrichedPrompt } as TRequest);
  }

  /**
   * Build prompt with existing book context injected.
   * This is the shared logic extracted from all Book Creator use cases.
   */
  protected buildEnrichedPrompt(request: TRequest): string {
    const userInstruction = request.prompt;
    const { scribomateBookData } = request;

    // If no book data, return just the user instruction
    if (!scribomateBookData?.book) {
      return userInstruction;
    }

    // Extract book context using the existing parser
    const extractedData = BookContextRequestParser.extractContextData({
      scribomateBookData,
      userInstruction,
    });

    // Format book context (genre, setting, characters, etc.)
    const bookContextFormatted = BookContextRequestParser.formatBookContext(
      extractedData.bookContext
    );

    // If no meaningful book context, return just the user instruction
    if (!bookContextFormatted || bookContextFormatted.trim().length < MIN_BOOK_CONTEXT_LENGTH) {
      return userInstruction;
    }

    // Log enrichment for debugging
    logger.debug('Enriching prompt with book context', {
      context: this.constructor.name,
      metadata: {
        userInstructionLength: userInstruction.length,
        bookContextLength: bookContextFormatted.length,
      }
    });

    // Combine user instruction with book context
    // Use clear headers for structured prompt formatting
    // Leading newlines ensure header starts on new line after userTemplate text
    return `\n\n## BENUTZERANWEISUNG\n**${userInstruction}**\n\n${bookContextFormatted}`;
  }

  /**
   * Extract book context metadata for conditional prompt guidance.
   * Overridden from EntityCreatorBaseUseCase to add BookContext metadata support.
   */
  protected extractContextMetadata(): BookContextMetadata | undefined {
    if (!this.currentRequest?.scribomateBookData?.book) {
      return undefined;
    }

    const extractedData = BookContextRequestParser.extractContextData({
      scribomateBookData: this.currentRequest.scribomateBookData,
    });

    return ContextMetadataExtractor.extract(extractedData.bookContext);
  }

  /**
   * Override getUserTemplate to include context metadata for conditional guidance.
   * This enables prompts to adapt based on which book entities are present.
   */
  protected override getUserTemplate(): (formattedPrompt: string) => string {
    const locale = this._currentLocale;
    const entityName = this.getEntityName();
    const contextMetadata = this.extractContextMetadata();

    try {
      const { userMessage: templateWithPlaceholder } = PromptBuilderService.buildPrompt({
        entityName,
        locale,
        userInput: '__USER_INPUT__',
        contextMetadata, // NEW: Pass context metadata for conditional guidance
      });

      return (formattedPrompt: string) => {
        return templateWithPlaceholder.replace('__USER_INPUT__', formattedPrompt);
      };
    } catch (error) {
      // Pattern-B-detection (subclass overrides getFallbackSystemMessage =
      // inline-prompt builder owns the message) → DEBUG; otherwise WARN.
      const usesInlineFallback =
        this.getFallbackSystemMessage !==
        Object.getPrototypeOf(Object.getPrototypeOf(this)).getFallbackSystemMessage;
      const level = usesInlineFallback ? 'debug' : 'warn';
      logger[level](`Using fallback user template for ${entityName}`, {
        context: this.constructor.name,
        metadata: { locale, error: error instanceof Error ? error.message : 'Unknown error' }
      });
      return (formattedPrompt: string) => formattedPrompt;
    }
  }

  /**
   * Override getSystemMessage to include context metadata for conditional guidance.
   */
  protected override getSystemMessage(request?: TRequest): string {
    const bookType = this.extractBookType(request);
    const locale = request?.bookLanguage || this._currentLocale;
    const entityName = this.getEntityName();
    const contextMetadata = this.extractContextMetadata();

    try {
      const { systemMessage } = PromptBuilderService.buildPrompt({
        entityName,
        locale,
        userInput: '',
        bookType,
        contextMetadata, // NEW: Pass context metadata for conditional guidance
      });
      return systemMessage;
    } catch (error) {
      // Pattern-B-detection (subclass overrides getFallbackSystemMessage =
      // inline-prompt builder owns the message) → DEBUG; otherwise ERROR.
      const usesInlineFallback =
        this.getFallbackSystemMessage !==
        Object.getPrototypeOf(Object.getPrototypeOf(this)).getFallbackSystemMessage;
      const level = usesInlineFallback ? 'debug' : 'error';
      logger[level](`Failed to build ${entityName} system message`, {
        context: this.constructor.name,
        metadata: { locale, bookType, error: error instanceof Error ? error.message : 'Unknown error' }
      });
      return this.getFallbackSystemMessage(locale);
    }
  }

  // Domain exec config overrides — look up values from BOOK_CREATOR_EXEC_CONFIG
  // keyed by this.useCase. Each concrete subclass must define its useCase property.

  protected override getUseCaseMaxTokens(): number {
    return BOOK_CREATOR_EXEC_CONFIG[this.useCase as BookCreatorUseCase]?.maxTokens ?? super.getUseCaseMaxTokens();
  }

  protected override getUseCaseRetries(): number {
    return BOOK_CREATOR_EXEC_CONFIG[this.useCase as BookCreatorUseCase]?.retries ?? super.getUseCaseRetries();
  }

  protected override getUseCaseRetryTier(): SimpleTier | undefined {
    return BOOK_CREATOR_EXEC_CONFIG[this.useCase as BookCreatorUseCase]?.retryTier;
  }
}

// Re-export types for convenience
export type { Locale, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
