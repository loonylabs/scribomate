// src/usecases/ai-usecases/book-creator/create-plot.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { plotSchema } from '@/lib/ai/schemas';

/**
 * Interface for the plot creation request
 */
export interface CreatePlotRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the plot details.
 * Uses English internal keys.
 */
export interface PlotDetails {
  name: string;
  description: string;
  keyMoments?: string[];
}

/**
 * Interface for the plot creation result
 */
export interface CreatePlotResult extends BaseAIResult {
  generatedContent: string;
  plots: PlotDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating literature plots using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreatePlotUseCase extends BookCreatorBaseUseCase<
  CreatePlotRequest,
  CreatePlotResult
> {
  readonly useCase: UseCase = 'generate-plot';

  /** EntityTransformer for plot schema */
  private readonly transformer = new EntityTransformer<PlotDetails[]>(plotSchema);

  protected getEntityName(): string {
    return 'plot';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Handlungsstrukturen. Erstelle detaillierte Plot-Vorschläge im JSON-Format.'
      : 'You are an expert in plot structures. Create detailed plot suggestions in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreatePlotResult {
    let plots: PlotDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of plots');
      }

      // Transform using EntityTransformer (locale-aware)
      plots = this.transformer.fromLLM(rawData, this._currentLocale);

      // Validate and ensure arrays
      plots = plots.map((plot, index) => {
        if (!plot.name || !plot.description) {
          logger.warn('Plot is missing required fields', {
            context: this.constructor.name,
            metadata: { index, plot }
          });
        }

        return {
          ...plot,
          keyMoments: plot.keyMoments || [],
        };
      });

    } catch (error) {
      logger.error('Failed to create valid plot details', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content
        }
      });
    }

    return {
      generatedContent: content,
      plots,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createPlotUseCase = new CreatePlotUseCase();
