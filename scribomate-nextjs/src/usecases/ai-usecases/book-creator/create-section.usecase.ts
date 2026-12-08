// src/usecases/ai-usecases/book-creator/create-section.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { sectionSchema } from '@/lib/ai/schemas';

/**
 * Interface for the section creation request
 */
export interface CreateSectionRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the section details.
 * Uses English internal keys.
 */
export interface SectionDetails {
  name: string;
  description: string;
}

/**
 * Interface for the section creation result
 */
export interface CreateSectionResult extends BaseAIResult {
  generatedContent: string;
  sections: SectionDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for creating book sections/scenes using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateSectionUseCase extends BookCreatorBaseUseCase<
  CreateSectionRequest,
  CreateSectionResult
> {
  readonly useCase: UseCase = 'generate-section';

  /** EntityTransformer for section schema */
  private readonly transformer = new EntityTransformer<SectionDetails[]>(sectionSchema);

  protected getEntityName(): string {
    return 'section';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Buchstruktur. Erstelle detaillierte Abschnitts-Vorschläge im JSON-Format.'
      : 'You are an expert in book structure. Create detailed section suggestions in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSectionResult {
    let sections: SectionDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of sections');
      }

      // Transform using EntityTransformer (locale-aware)
      sections = this.transformer.fromLLM(rawData, this._currentLocale);

      // Validate
      sections = sections.map((section, index) => {
        if (!section.name || !section.description) {
          logger.warn('Section is missing required fields', {
            context: this.constructor.name,
            metadata: { index, section }
          });
        }

        return {
          name: section.name || '',
          description: section.description || '',
        };
      });

    } catch (error) {
      logger.error('Failed to create valid section details', {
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
      sections,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createSectionUseCase = new CreateSectionUseCase();
