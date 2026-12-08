// src/usecases/ai-usecases/book-creator/create-style.usecase.ts
import { BookCreatorBaseUseCase, BaseBookCreatorRequest, type Locale } from './book-creator-base.usecase';
import { BaseAIResult } from '../base';
import { logger } from '@/lib/logging';
import { type UseCase } from '@/shared/config/usecase.config';

// Schema transformation
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import { styleSchema } from '@/lib/ai/schemas';

/**
 * Interface for the style creation request
 */
export interface CreateStyleRequest extends BaseBookCreatorRequest {
  prompt: string;
  bookLanguage?: Locale;
}

/**
 * Interface for the style details
 * Uses English internal keys
 */
export interface StyleDetails {
  name: string;
  description: string;
  proseStyle: string;
  tone: string[];
  sentenceStructure?: string;
  vocabularyLevel?: string;
  dialogueStyle?: string;
  descriptionDensity?: string;
  styleInfluences?: string;
  avoidances?: string;
}

/**
 * Interface for the style creation result
 */
export interface CreateStyleResult extends BaseAIResult {
  generatedContent: string;
  styles: StyleDetails[];
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Default fallback styles when LLM fails or returns insufficient data.
 * Used to ensure exactly 2 styles are always returned.
 */
const DEFAULT_STYLE_OPTIONS: StyleDetails[] = [
  {
    name: 'Literary Voice',
    description: 'A rich, layered writing style with attention to rhythm, imagery, and emotional resonance.',
    proseStyle: 'literary',
    tone: ['melancholic', 'hopeful'],
    sentenceStructure: 'varied',
    vocabularyLevel: 'rich',
    dialogueStyle: 'naturalistic',
    descriptionDensity: 'rich',
    styleInfluences: 'Lyrical prose with attention to sensory detail',
    avoidances: 'Cliches, rushed pacing, superficial descriptions'
  },
  {
    name: 'Commercial Clarity',
    description: 'Clear, accessible prose focused on story momentum and reader engagement.',
    proseStyle: 'commercial',
    tone: ['suspenseful', 'hopeful'],
    sentenceStructure: 'varied',
    vocabularyLevel: 'moderate',
    dialogueStyle: 'naturalistic',
    descriptionDensity: 'moderate',
    styleInfluences: 'Fast-paced storytelling with strong hooks',
    avoidances: 'Purple prose, excessive description, slow pacing'
  }
];

/**
 * Use case for creating writing styles using AI.
 *
 * Extends BookCreatorBaseUseCase for:
 * - Locale management
 * - Book context enrichment
 * - PromptBuilderService integration
 */
export class CreateStyleUseCase extends BookCreatorBaseUseCase<
  CreateStyleRequest,
  CreateStyleResult
> {
  readonly useCase: UseCase = 'generate-style';

  /** EntityTransformer for style schema */
  private readonly transformer = new EntityTransformer<StyleDetails[]>(styleSchema);

  protected getEntityName(): string {
    return 'style';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Experte für Schreibstile und literarische Stimmen. Erstelle detaillierte Stilbeschreibungen im JSON-Format.'
      : 'You are an expert in writing styles and literary voices. Create detailed style descriptions in JSON format.';
  }

  /**
   * Transform LLM response using EntityTransformer.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateStyleResult {
    let styles: StyleDetails[] = [];

    try {
      const rawData: unknown = JSON.parse(content);

      if (!Array.isArray(rawData)) {
        throw new Error('Response is not an array of styles');
      }

      if (rawData.length !== 2) {
        logger.warn(`Expected 2 styles, but got ${rawData.length}`, {
          context: this.constructor.name,
          metadata: { locale: this._currentLocale }
        });
      }

      // Transform using EntityTransformer (locale-aware)
      styles = this.transformer.fromLLM(rawData, this._currentLocale);

      // Post-process: Validate and ensure required fields
      styles = styles.map((style, index) => {
        // Validate required fields
        if (!style.name || !style.description || !style.proseStyle) {
          logger.warn('Style is missing required fields', {
            context: this.constructor.name,
            metadata: { index, style }
          });
        }

        // Ensure tone is always an array
        if (!Array.isArray(style.tone)) {
          style.tone = style.tone ? [style.tone] : ['neutral'];
        }

        return style;
      });

      // Ensure exactly 2 styles
      if (styles.length < 2) {
        for (let i = styles.length; i < 2; i++) {
          styles.push(DEFAULT_STYLE_OPTIONS[i]);
        }
      }

    } catch (error) {
      logger.error('Failed to create valid style details', {
        context: this.constructor.name,
        metadata: {
          error: error instanceof Error ? error.message : 'Unknown error',
          locale: this._currentLocale,
          content
        }
      });

      // Use fallback styles
      styles = [...DEFAULT_STYLE_OPTIONS];
    }

    return {
      generatedContent: content,
      styles,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const createStyleUseCase = new CreateStyleUseCase();
