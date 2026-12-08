// src/usecases/ai-usecases/book-creator/create-character.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { characterSchema } from '@/lib/ai/schemas';

/**
 * Interface for the character creation request
 */
export interface CreateCharacterRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the character relationships
 * Uses English internal keys
 */
export interface CharacterRelationships {
  family?: string;
  friends?: string;
  rivals?: string;
}

/**
 * Interface for the character details
 * Uses English internal keys
 */
export interface CharacterDetails {
  name: string;
  description: string;
  appearance?: string;
  strengths?: string[];
  weaknesses?: string[];
  selfImage?: string;
  relationships?: CharacterRelationships;
  specialty?: string;
  speakingStyle?: string;
}

/**
 * Interface for the character creation result
 */
export interface CreateCharacterResult extends BaseAIResult {
  generatedContent: string;
  characters: CharacterDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating literary characters using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateCharacterUseCase extends BookCreatorBaseUseCase<
  CreateCharacterRequest,
  CreateCharacterResult
> {
  readonly useCase: UseCase = 'generate-character';

  /** EntityTransformer for character schema */
  private readonly transformer = new EntityTransformer<CharacterDetails[]>(characterSchema);

  protected getEntityName(): string {
    return 'character';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Charakterdesigner für Geschichten. Erstelle detaillierte Charaktere im JSON-Format.'
      : 'You are a character designer for stories. Create detailed characters in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateCharacterResult {
    let characters: CharacterDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of characters');
      }

      // Transform using EntityTransformer (locale-aware)
      characters = this.transformer.fromLLM(rawData, this._currentLocale);

      // Validate required fields
      characters.forEach((character, index) => {
        if (!character.name || !character.description) {
          logger.warn('Character is missing required fields', {
            context: this.constructor.name,
            metadata: { index, character }
          });
        }
      });

    } catch (error) {
      logger.error('Failed to create valid character details', {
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
      characters,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createCharacterUseCase = new CreateCharacterUseCase();
