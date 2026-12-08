// src/usecases/ai-usecases/book-creator/create-genre.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { genreSchema } from '@/lib/ai/schemas';

/**
 * Interface for the genre creation request
 */
export interface CreateGenreRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the genre details.
 * Uses English internal keys.
 */
export interface GenreDetails {
  name: string;
  description: string;
  coreElements?: string[];
}

/**
 * Interface for the genre creation result
 */
export interface CreateGenreResult extends BaseAIResult {
  generatedContent: string;
  genres: GenreDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating literature genres using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateGenreUseCase extends BookCreatorBaseUseCase<
  CreateGenreRequest,
  CreateGenreResult
> {
  readonly useCase: UseCase = 'generate-genre';

  /** EntityTransformer for genre schema */
  private readonly transformer = new EntityTransformer<GenreDetails[]>(genreSchema);

  protected getEntityName(): string {
    return 'genre';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für literarische Genres. Erstelle detaillierte Genre-Vorschläge im JSON-Format.'
      : 'You are an expert in literary genres. Create detailed genre suggestions in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateGenreResult {
    let genres: GenreDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of genres');
      }

      // Transform using EntityTransformer (locale-aware)
      genres = this.transformer.fromLLM(rawData, this._currentLocale);

      // Validate and ensure arrays
      genres = genres.map((genre, index) => {
        if (!genre.name || !genre.description) {
          logger.warn('Genre is missing required fields', {
            context: this.constructor.name,
            metadata: { index, genre }
          });
        }

        return {
          ...genre,
          coreElements: genre.coreElements || [],
        };
      });

    } catch (error) {
      logger.error('Failed to create valid genre details', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content
        }
      });

      // Provide fallback
      genres = [{
        name: this._currentLocale === 'de' ? 'Generiertes Genre' : 'Generated Genre',
        description: this._currentLocale === 'de'
          ? 'Ein Genre, das von der KI erstellt wurde.'
          : 'A genre created by AI.',
        coreElements: []
      }];
    }

    return {
      generatedContent: content,
      genres,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createGenreUseCase = new CreateGenreUseCase();
