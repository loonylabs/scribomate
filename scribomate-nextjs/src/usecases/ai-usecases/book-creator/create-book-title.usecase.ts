// src/usecases/ai-usecases/book-creator/create-book-title.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { bookTitleSchema } from '@/lib/ai/schemas';

/**
 * Interface for the book title creation request
 */
export interface CreateBookTitleRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the book title details
 * Uses English internal keys matching the schema (book-title.schema.ts)
 */
export interface BookTitleDetails {
  name: string;
  description: string;
  coreElements: string[];
}

/**
 * Interface for the book title creation result
 */
export interface CreateBookTitleResult extends BaseAIResult {
  generatedContent: string;
  titles: BookTitleDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating book titles using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateBookTitleUseCase extends BookCreatorBaseUseCase<
  CreateBookTitleRequest,
  CreateBookTitleResult
> {
  readonly useCase: UseCase = 'generate-title';

  /** EntityTransformer for book title schema */
  private readonly transformer = new EntityTransformer<BookTitleDetails[]>(bookTitleSchema);

  protected getEntityName(): string {
    return 'bookTitle';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Kreativ-Experte für Buchtitel. Erstelle kreative Titelvorschläge im JSON-Format.'
      : 'You are a creative expert for book titles. Create creative title suggestions in JSON format.';
  }

  /**
   * Creates the result object using EntityTransformer for locale-aware mapping.
   * Transforms LLM response keys (Title_Name/title_name) to internal keys (name).
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateBookTitleResult {
    let titles: BookTitleDetails[] = [];

    try {
      const parsed = JSON.parse(content);

      if (!Array.isArray(parsed)) {
        throw new Error('Response is not an array of titles');
      }

      // Transform using EntityTransformer (locale-aware)
      titles = this.transformer.fromLLM(parsed, this._currentLocale) as BookTitleDetails[];

      // Ensure coreElements is always an array
      titles = titles.map(title => ({
        ...title,
        coreElements: Array.isArray(title.coreElements) ? title.coreElements : [],
      }));

      logger.debug('Book titles parsed successfully', {
        context: this.constructor.name,
        metadata: {
          titleCount: titles.length,
          firstTitle: titles[0]?.name,
        }
      });

    } catch (error) {
      logger.error('Failed to create valid title details', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          content
        }
      });

      // Provide fallback title details in case of parsing error
      const isDE = this._currentLocale === 'de';
      titles = [{
        name: isDE ? 'Generierter Titel' : 'Generated Title',
        description: isDE
          ? 'Ein Titel, der von der KI erstellt wurde, aber Formatierungsprobleme aufweist.'
          : 'A title created by AI that has formatting issues.',
        coreElements: [isDE ? 'unbekannt' : 'unknown']
      }];
    }

    return {
      generatedContent: content,
      titles,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createBookTitleUseCase = new CreateBookTitleUseCase();
