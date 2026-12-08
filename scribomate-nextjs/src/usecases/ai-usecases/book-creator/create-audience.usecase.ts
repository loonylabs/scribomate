// src/usecases/ai-usecases/book-creator/create-audience.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { audienceSchema } from '@/lib/ai/schemas';

/**
 * Interface for the audience creation request
 */
export interface CreateAudienceRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Valid parent group values
 */
export type ParentGroup = 'Child' | 'Teen' | 'Adult' | 'Senior' | 'All';

/**
 * Interface for the audience details.
 * Uses English internal keys.
 */
export interface AudienceDetails {
  name: string;
  description: string;
  parentGroup?: ParentGroup;
  ageRange?: string;
  needs?: string[];
  preferences?: string[];
  dislikes?: string[];
  intellectLevel?: string;
  interests?: string[];
}

/**
 * Interface for the audience creation result
 */
export interface CreateAudienceResult extends BaseAIResult {
  generatedContent: string;
  audiences: AudienceDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating literature audiences using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateAudienceUseCase extends BookCreatorBaseUseCase<
  CreateAudienceRequest,
  CreateAudienceResult
> {
  readonly useCase: UseCase = 'generate-audience';

  /** EntityTransformer for audience schema */
  private readonly transformer = new EntityTransformer<AudienceDetails[]>(audienceSchema);

  protected getEntityName(): string {
    return 'audience';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Zielgruppenanalyse. Erstelle detaillierte Zielgruppen-Vorschläge im JSON-Format.'
      : 'You are an expert in audience analysis. Create detailed audience suggestions in JSON format.';
  }

  /**
   * Infer parent group from age range
   */
  private inferParentGroup(ageRange?: string): ParentGroup {
    if (!ageRange) return 'All';

    const lowerAge = parseInt(ageRange.split('-')[0], 10);
    if (isNaN(lowerAge)) return 'All';

    if (lowerAge <= 12) return 'Child';
    if (lowerAge <= 17) return 'Teen';
    if (lowerAge <= 65) return 'Adult';
    return 'Senior';
  }

  /**
   * Validate parent group value
   */
  private isValidParentGroup(value: unknown): value is ParentGroup {
    const validGroups: ParentGroup[] = ['Child', 'Teen', 'Adult', 'Senior', 'All'];
    return typeof value === 'string' && validGroups.includes(value as ParentGroup);
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateAudienceResult {
    let audiences: AudienceDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of audiences');
      }

      // Transform using EntityTransformer (locale-aware)
      audiences = this.transformer.fromLLM(rawData, this._currentLocale);

      // Validate and ensure arrays + parentGroup
      audiences = audiences.map((audience, index) => {
        if (!audience.name || !audience.description) {
          logger.warn('Audience is missing required fields', {
            context: this.constructor.name,
            metadata: { index, audience }
          });
        }

        // Validate and fix parentGroup
        if (!this.isValidParentGroup(audience.parentGroup)) {
          logger.warn('Audience has invalid parentGroup, inferring from ageRange', {
            context: this.constructor.name,
            metadata: { index, parentGroup: audience.parentGroup }
          });
          audience.parentGroup = this.inferParentGroup(audience.ageRange);
        }

        // Ensure arrays
        return {
          ...audience,
          needs: audience.needs || [],
          preferences: audience.preferences || [],
          dislikes: audience.dislikes || [],
          interests: audience.interests || [],
        };
      });

    } catch (error) {
      logger.error('Failed to create valid audience details', {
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
      audiences,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createAudienceUseCase = new CreateAudienceUseCase();
