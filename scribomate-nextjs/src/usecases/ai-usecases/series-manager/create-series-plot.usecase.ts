// src/usecases/ai-usecases/series-manager/create-series-plot.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from '../book-creator/book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { seriesPlotSchema } from '@/lib/ai/schemas';

/**
 * Interface for the series plot creation request
 */
export interface CreateSeriesPlotRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the series plot result
 */
export interface SeriesPlotDetails {
  mainPlot: string;
  mainTheme: string;
  overarchingConflict: string;
  suggestedEpisodeCount?: number;
}

/**
 * Interface for the series plot creation result
 */
export interface CreateSeriesPlotResult extends BaseAIResult {
  generatedContent: string;
  plots: SeriesPlotDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for generating the main plot/theme for a book series.
 */
export class CreateSeriesPlotUseCase extends BookCreatorBaseUseCase<
  CreateSeriesPlotRequest,
  CreateSeriesPlotResult
> {
  readonly useCase: UseCase = 'generate-series-plot';

  private readonly transformer = new EntityTransformer<SeriesPlotDetails[]>(seriesPlotSchema);

  protected getEntityName(): string {
    return 'series-plot';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Buchserien-Handlungen. Erstelle einen übergreifenden Handlungsbogen und ein Thema im JSON-Format als Array.'
      : 'You are an expert in book series plots. Create an overarching plot arc and theme in JSON format as an array.';
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSeriesPlotResult {
    let plots: SeriesPlotDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);
      const dataArray = Array.isArray(rawData) ? rawData : [rawData];

      plots = this.transformer.fromLLM(dataArray, this._currentLocale);

      plots = plots.map((plot) => ({
        mainPlot: plot.mainPlot || '',
        mainTheme: plot.mainTheme || '',
        overarchingConflict: plot.overarchingConflict || '',
        suggestedEpisodeCount: plot.suggestedEpisodeCount,
      }));
    } catch (error) {
      logger.error('Failed to parse series plot', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content,
        },
      });

      plots = [
        {
          mainPlot:
            this._currentLocale === 'de'
              ? 'Generierte Haupthandlung'
              : 'Generated Main Plot',
          mainTheme:
            this._currentLocale === 'de'
              ? 'Generiertes Thema'
              : 'Generated Theme',
          overarchingConflict:
            this._currentLocale === 'de'
              ? 'Generierter Konflikt'
              : 'Generated Conflict',
        },
      ];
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

export const createSeriesPlotUseCase = new CreateSeriesPlotUseCase();
