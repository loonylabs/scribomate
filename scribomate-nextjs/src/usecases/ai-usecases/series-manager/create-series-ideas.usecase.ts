// src/usecases/ai-usecases/series-manager/create-series-ideas.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from '../book-creator/book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { seriesIdeasSchema } from '@/lib/ai/schemas';

/**
 * Interface for the series ideas creation request
 */
export interface CreateSeriesIdeasRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for a single episode idea
 */
export interface SeriesIdeaDetails {
  title: string;
  description: string;
  plotHook: string;
  suggestedOrder?: number;
}

/**
 * Interface for the series ideas creation result
 */
export interface CreateSeriesIdeasResult extends BaseAIResult {
  generatedContent: string;
  ideas: SeriesIdeaDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for generating episode ideas for a book series.
 *
 * The frontend sends series context (genre, setting, audience, existing episodes)
 * as part of the userInstruction prompt.
 */
export class CreateSeriesIdeasUseCase extends BookCreatorBaseUseCase<
  CreateSeriesIdeasRequest,
  CreateSeriesIdeasResult
> {
  readonly useCase: UseCase = 'generate-series-ideas';

  private readonly transformer = new EntityTransformer<SeriesIdeaDetails[]>(seriesIdeasSchema);

  protected getEntityName(): string {
    return 'series-ideas';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Buchserien-Konzepte. Erstelle kreative Episoden-Ideen für die Serie im JSON-Format als Array.'
      : 'You are an expert in book series concepts. Create creative episode ideas for the series in JSON format as an array.';
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSeriesIdeasResult {
    let ideas: SeriesIdeaDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of episode ideas');
      }

      ideas = this.transformer.fromLLM(rawData, this._currentLocale);

      ideas = ideas.map((idea, index) => {
        if (!idea.title || !idea.description) {
          logger.warn('Episode idea is missing required fields', {
            context: this.constructor.name,
            metadata: { index, idea },
          });
        }

        return {
          ...idea,
          plotHook: idea.plotHook || '',
          suggestedOrder: idea.suggestedOrder ?? index + 1,
        };
      });
    } catch (error) {
      logger.error('Failed to parse series ideas', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content,
        },
      });

      ideas = [
        {
          title: this._currentLocale === 'de' ? 'Generierte Episode' : 'Generated Episode',
          description:
            this._currentLocale === 'de'
              ? 'Eine von der KI generierte Episoden-Idee.'
              : 'An AI-generated episode idea.',
          plotHook: '',
          suggestedOrder: 1,
        },
      ];
    }

    return {
      generatedContent: content,
      ideas,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createSeriesIdeasUseCase = new CreateSeriesIdeasUseCase();
