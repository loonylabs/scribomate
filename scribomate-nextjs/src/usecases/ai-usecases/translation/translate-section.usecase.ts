/**
 * TranslateSectionUseCase
 *
 * Translates a book section's name and content to a target language using AI.
 * Preserves formatting, paragraph structure, and literary tone.
 *
 * @since Translation Foundation (TR01)
 */

import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '@/usecases/ai-usecases/base/entity-creator-base.usecase';
import { BaseAIResult } from '@loonylabs/llm-middleware';
import type { UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import { logger } from '@/lib/logging';

// =============================================================================
// Types
// =============================================================================

export interface TranslateSectionInput {
  sourceText: string;
  sourceName: string;
  sourceLocale: string;
  targetLocale: string;
}

export interface TranslateSectionRequest extends BaseEntityCreatorRequest {
  prompt: TranslateSectionInput;
  bookLanguage: Locale;
  model: string;
}

export interface TranslateSectionResult extends BaseAIResult {
  translatedName: string;
  translatedContent: string;
}

// =============================================================================
// UseCase
// =============================================================================

class TranslateSectionUseCaseImpl extends EntityCreatorBaseUseCase<
  TranslateSectionRequest,
  TranslateSectionResult
> {
  readonly useCase: UseCase = 'translate-section';

  protected getEntityName(): string {
    return 'section-translation';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return `You are a professional literary translator. You translate book content while preserving the original tone, style, formatting, and paragraph structure. You respond only with the requested JSON output, no commentary.`;
  }

  /**
   * Override system message to use a translation-specific prompt
   * (PromptBuilderService won't have a 'section-translation' template).
   */
  protected override getSystemMessage(): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: TranslateSectionInput): string {
    const { sourceText, sourceName, sourceLocale, targetLocale } = input;

    return `Translate the following book section from ${sourceLocale.toUpperCase()} to ${targetLocale.toUpperCase()}.

RULES:
- Preserve all paragraph breaks and formatting
- Maintain the same tone, style, and literary quality
- Keep proper nouns unchanged unless they have established translations
- Do NOT add or remove content
- Return ONLY the translation, no commentary

SECTION NAME: ${sourceName}

SECTION CONTENT:
${sourceText}

Respond in this exact JSON format:
{
  "translatedName": "translated section name",
  "translatedContent": "translated section content with preserved paragraph breaks"
}`;
  }

  protected createResult(content: string, usedPrompt: string, thinking?: string): TranslateSectionResult {
    try {
      // Clean potential markdown code fences from response
      const cleaned = content
        .replace(/^```(?:json)?\s*\n?/i, '')
        .replace(/\n?```\s*$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned);

      return {
        translatedName: parsed.translatedName || '',
        translatedContent: parsed.translatedContent || '',
        generatedContent: cleaned,
        model: '',
        usedPrompt,
        thinking,
      };
    } catch (error) {
      logger.error('Failed to parse translation response', {
        context: 'TranslateSectionUseCase',
        metadata: { error: error instanceof Error ? error.message : 'Unknown', contentPreview: content.slice(0, 200) },
      });

      // Fallback: treat entire content as translatedContent
      return {
        translatedName: '',
        translatedContent: content.trim(),
        generatedContent: content,
        model: '',
        usedPrompt,
        thinking,
      };
    }
  }
}

export const translateSectionUseCase = new TranslateSectionUseCaseImpl();
