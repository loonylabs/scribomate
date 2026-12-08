// src/usecases/ai-usecases/book-creator/create-setting.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { settingSchema } from '@/lib/ai/schemas';

/**
 * Interface for the setting creation request
 */
export interface CreateSettingRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the atmosphere details.
 * Uses English internal keys.
 */
export interface AtmosphereDetails {
  mood: string;
  sensoryDetails: string[];
  thematicElements: string[];
}

/**
 * Interface for the setting details.
 * Uses English internal keys.
 */
export interface SettingDetails {
  name: string;
  description: string;
  location?: string;
  timePeriod?: string;
  atmosphere?: AtmosphereDetails;
}

/**
 * Interface for the setting creation result
 */
export interface CreateSettingResult extends BaseAIResult {
  generatedContent: string;
  settings: SettingDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating literary settings using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateSettingUseCase extends BookCreatorBaseUseCase<
  CreateSettingRequest,
  CreateSettingResult
> {
  readonly useCase: UseCase = 'generate-setting';

  /** EntityTransformer for setting schema */
  private readonly transformer = new EntityTransformer<SettingDetails[]>(settingSchema);

  protected getEntityName(): string {
    return 'setting';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für literarische Settings. Erstelle detaillierte Setting-Vorschläge im JSON-Format.'
      : 'You are an expert in literary settings. Create detailed setting suggestions in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSettingResult {
    let settings: SettingDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of settings');
      }

      // Transform using EntityTransformer (locale-aware)
      settings = this.transformer.fromLLM(rawData, this._currentLocale);

      // Validate and ensure nested objects
      settings = settings.map((setting, index) => {
        if (!setting.name || !setting.description) {
          logger.warn('Setting is missing required fields', {
            context: this.constructor.name,
            metadata: { index, setting }
          });
        }

        // Ensure atmosphere structure
        if (!setting.atmosphere) {
          setting.atmosphere = {
            mood: '',
            sensoryDetails: [],
            thematicElements: []
          };
        } else {
          setting.atmosphere.sensoryDetails = setting.atmosphere.sensoryDetails || [];
          setting.atmosphere.thematicElements = setting.atmosphere.thematicElements || [];
        }

        return setting;
      });

    } catch (error) {
      logger.error('Failed to create valid setting details', {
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
      settings,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createSettingUseCase = new CreateSettingUseCase();
