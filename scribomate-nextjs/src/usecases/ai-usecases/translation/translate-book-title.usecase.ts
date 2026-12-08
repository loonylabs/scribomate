/**
 * TranslateBookTitleUseCase
 *
 * Translates a book title to a target language using AI.
 * Returns only the translated title string.
 *
 * @since Multi-Locale Exports (TR-Title)
 */

import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest } from '@/usecases/ai-usecases/base/entity-creator-base.usecase';
import { BaseAIResult } from '@loonylabs/llm-middleware';
import type { UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import { logger } from '@/lib/logging';

// =============================================================================
// Types
// =============================================================================

export interface TranslateBookTitleInput {
  sourceTitle: string;
  sourceLocale: string;
  targetLocale: string;
}

export interface TranslateBookTitleRequest extends BaseEntityCreatorRequest {
  prompt: TranslateBookTitleInput;
  bookLanguage: Locale;
  model: string;
}

export interface TranslateBookTitleResult extends BaseAIResult {
  translatedTitle: string;
}

// =============================================================================
// UseCase
// =============================================================================

class TranslateBookTitleUseCaseImpl extends EntityCreatorBaseUseCase<
  TranslateBookTitleRequest,
  TranslateBookTitleResult
> {
  readonly useCase: UseCase = 'translate-book-title';


  protected getEntityName(): string {
    return 'book-title-translation';
  }

  protected getFallbackSystemMessage(_locale: Locale): string {
    return `You are a professional literary translator. You translate book titles while preserving their tone, style, and literary quality. You respond only with the requested JSON output, no commentary.`;
  }

  protected override getSystemMessage(): string {
    return this.getFallbackSystemMessage(this._currentLocale);
  }

  protected formatUserMessage(input: TranslateBookTitleInput): string {
    const { sourceTitle, sourceLocale, targetLocale } = input;

    return `Translate the following book title from ${sourceLocale.toUpperCase()} to ${targetLocale.toUpperCase()}.

RULES:
- Preserve the literary tone and style
- Keep proper nouns unchanged unless they have established translations
- Return ONLY the translated title, no commentary

BOOK TITLE: ${sourceTitle}

Respond in this exact JSON format:
{
  "translatedTitle": "translated book title"
}`;
  }

  protected createResult(content: string, usedPrompt: string, thinking?: string): TranslateBookTitleResult {
    try {
      const cleaned = content
        .replace(/^```(?:json)?\s*\n?/i, '')
        .replace(/\n?```\s*$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned);

      return {
        translatedTitle: parsed.translatedTitle || '',
        generatedContent: cleaned,
        model: '',
        usedPrompt,
        thinking,
      };
    } catch (error) {
      logger.error('Failed to parse book title translation response', {
        context: 'TranslateBookTitleUseCase',
        metadata: { error: error instanceof Error ? error.message : 'Unknown', contentPreview: content.slice(0, 200) },
      });

      // Fallback: treat entire content as translatedTitle (trimmed)
      return {
        translatedTitle: content.trim(),
        generatedContent: content,
        model: '',
        usedPrompt,
        thinking,
      };
    }
  }
}

export const translateBookTitleUseCase = new TranslateBookTitleUseCaseImpl();
