/**
 * TranslateProtagonistToEnglishUseCase
 *
 * Translates an IllustrationCharacter's visual description to English.
 * Used when the book is in a non-English language but we need English
 * descriptions for TTI (text-to-image) models.
 *
 * This is a simple, lightweight UseCase designed for small models.
 * It takes the visual description and returns an English version.
 */

import { IllustrationBaseUseCase, IllustrationBaseRequest } from './illustration-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { CharacterVisualDetails } from '@/shared/types/tti.character.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { type UseCase } from '@/shared/config/usecase.config';

// ============================================
// REQUEST / RESULT TYPES
// ============================================

/**
 * Narrow input shape for the translator — intentionally decoupled from
 * `IllustrationCharacter` (R40 made that type slim; the canonical name /
 * visualDescription / details now live on the entity). Callers pass an
 * ad-hoc snapshot built from entity + active-render data.
 */
export interface TranslatableCharacter {
  id?: string;
  name: string;
  visualDescription: string;
  details?: CharacterVisualDetails;
}

/**
 * Input for the translation UseCase.
 */
export interface TranslateCharacterInput {
  /** The character to translate */
  character: TranslatableCharacter;
  /** Source language of the description */
  sourceLanguage: Locale;
}

/**
 * Request interface for the UseCase.
 */
export interface TranslateProtagonistToEnglishRequest extends IllustrationBaseRequest {
  prompt: TranslateCharacterInput;
  model?: string;
}

/**
 * Result interface from the UseCase.
 * Returns the English visual description string.
 */
export interface TranslateProtagonistToEnglishResult extends BaseAIResult {
  /** Translated visual description in English */
  visualDescriptionEnglish: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// USECASE CLASS
// ============================================

/**
 * UseCase for translating character visual descriptions to English.
 *
 * This UseCase:
 * - Takes an IllustrationCharacter with visualDescription
 * - Translates the visual description to English
 * - Returns the English description string for TTI use
 * - Is optimized for small/fast models (simple task)
 */
export class TranslateProtagonistToEnglishUseCase extends IllustrationBaseUseCase<
  TranslateProtagonistToEnglishRequest,
  TranslateProtagonistToEnglishResult
> {
  readonly useCase: UseCase = 'illustration-translate-protagonist';

  /**
   * Entity name for logging.
   */
  protected getEntityName(): string {
    return 'translate-protagonist';
  }

  /**
   * System message for translation task.
   */
  protected override getSystemMessage(): string {
    return `You are a professional translator specializing in visual character descriptions for children's book illustrations.

Your task is to translate character descriptions from the source language to English while:
1. Preserving all visual details accurately
2. Keeping the same tone suitable for children's books
3. Using natural, fluent English that works well for AI image generation
4. Creating a cohesive 2-3 sentence description

OUTPUT FORMAT: Return ONLY the translated description text. No JSON, no additional formatting.`;
  }

  /**
   * Fallback system message.
   */
  protected override getFallbackSystemMessage(): string {
    return 'Translate the character description to English. Return plain text only.';
  }

  /**
   * Format the user message with the description to translate.
   */
  protected formatUserMessage(input: TranslateCharacterInput): string {
    const { character, sourceLanguage } = input;

    const sourceLanguageName = sourceLanguage === 'de' ? 'German' : sourceLanguage;

    // Build a comprehensive description from character data
    let descriptionToTranslate = character.visualDescription;

    // Add details if available for more context
    if (character.details) {
      const details: string[] = [];
      if (character.details.appearance) details.push(`Appearance: ${character.details.appearance}`);
      if (character.details.clothing) details.push(`Clothing: ${character.details.clothing}`);
      if (character.details.distinctiveFeatures) details.push(`Features: ${character.details.distinctiveFeatures}`);
      if (character.details.age) details.push(`Age: ${character.details.age}`);

      if (details.length > 0) {
        descriptionToTranslate += `\n\nAdditional details:\n${details.join('\n')}`;
      }
    }

    return `Translate the following character description from ${sourceLanguageName} to English.
Return a single, cohesive description (2-3 sentences) that captures all visual details.
This will be used for AI image generation, so focus on visual appearance.

Character name: ${character.name}

Description to translate:
${descriptionToTranslate}

Return ONLY the translated description text in English, no JSON or formatting.`;
  }

  /**
   * Parse LLM response into translated description.
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): TranslateProtagonistToEnglishResult {
    // Clean up the response - just take the text
    const cleanContent = content.trim();

    // Basic validation - should be a reasonable description
    if (cleanContent.length < 20) {
      logger.warn('[TranslateProtagonistToEnglish] Response too short', {
        context: 'createResult',
        metadata: { length: cleanContent.length },
      });
    }

    logger.info('[TranslateProtagonistToEnglish] Successfully translated description', {
      context: 'createResult',
      metadata: {
        descriptionLength: cleanContent.length,
      }
    });

    return {
      generatedContent: content,
      visualDescriptionEnglish: cleanContent,
      model: this.modelConfig?.name || 'unknown',
      usedPrompt,
      thinking,
      inputTokens: 0,
      outputTokens: 0,
    };
  }
}

// Singleton instance for convenience
export const translateProtagonistToEnglishUseCase = new TranslateProtagonistToEnglishUseCase();
