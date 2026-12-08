/**
 * Generate Wild Ideas Use Case (Phase 0 - Wild Ideas Entry)
 *
 * Generates 10 radically different book loglines for creative breakthrough.
 * Uses high-temperature AI settings for maximum divergence and creativity.
 * Supports book type awareness for age-appropriate suggestions.
 * Supports multilingual output with DE/EN locales.
 *
 * Input: Optional constraint text, optional book type, optional locale
 * Output: Array of 10 diverse loglines (25-40 words each)
 *
 * Ported from Express backend.
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { BookType } from '@/shared/config/book-types.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';

// Localized wild ideas prompts
import {
  getWildIdeasSystemMessageDe,
  getWildIdeasUserTemplateDe,
  getFallbackLoglinesDe,
} from '@/lib/ai/prompts/de/whiteboard/wild-ideas.prompts';
import {
  getWildIdeasSystemMessageEn,
  getWildIdeasUserTemplateEn,
  getFallbackLoglinesEn,
} from '@/lib/ai/prompts/en/whiteboard/wild-ideas.prompts';

/**
 * Get localized system message based on locale and book type.
 */
function getLocalizedSystemMessage(locale: Locale, bookType?: BookType): string {
  return locale === 'en'
    ? getWildIdeasSystemMessageEn(bookType)
    : getWildIdeasSystemMessageDe(bookType);
}

/**
 * Get localized user template based on locale and constraint.
 */
function getLocalizedUserTemplate(locale: Locale, constraint?: string): string {
  return locale === 'en'
    ? getWildIdeasUserTemplateEn(constraint)
    : getWildIdeasUserTemplateDe(constraint);
}

/**
 * Get localized fallback loglines based on locale and book type.
 */
function getLocalizedFallbackLoglines(locale: Locale, bookType?: BookType): string[] {
  return locale === 'en'
    ? getFallbackLoglinesEn(bookType)
    : getFallbackLoglinesDe(bookType);
}

/* ========== Wild Ideas Interfaces ========== */

export interface GenerateWildIdeasRequest extends BaseAIRequest<string> {
  constraint?: string;
  model: string;
  bookId?: string;
  bookType?: BookType;
  bookLanguage?: Locale; // Locale for multilingual support (de/en)
}

export interface GenerateWildIdeasResult extends BaseAIResult {
  loglines: string[];
  model: string;
  generatedContent: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/* ========== Use Case Implementation ========== */

/**
 * Generate Wild Ideas Use Case
 * Returns 10 radically different loglines with high-temperature AI
 * Follows Book Creator pattern with getSystemMessage override
 * Supports multilingual output with DE/EN locales
 */
export class GenerateWildIdeasUseCase extends ScribomateBaseAIUseCase<
  string,
  GenerateWildIdeasRequest,
  GenerateWildIdeasResult
> {
  readonly useCase: UseCase = 'whiteboard-wild-ideas';

  private _currentConstraint?: string;
  private _currentBookType?: BookType;
  private _currentLocale: Locale = 'de';

  // Default system message (no book type, German)
  protected get systemMessage(): string {
    return getLocalizedSystemMessage(this._currentLocale);
  }

  /**
   * Override to inject book-type-specific and locale-specific instructions
   * Following Book Creator pattern
   */
  protected override getSystemMessage(request?: GenerateWildIdeasRequest): string {
    const bookType = this.extractBookType(request) || this._currentBookType;
    const locale = this._currentLocale;

    if (bookType) {
      logger.info('[GenerateWildIdeas] Using book type context', {
        context: 'GenerateWildIdeasUseCase',
        metadata: { bookType, locale }
      });
    }

    return getLocalizedSystemMessage(locale, bookType);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_formatted: string) => getLocalizedUserTemplate(this._currentLocale, this._currentConstraint);
  }

  public async execute(request: GenerateWildIdeasRequest): Promise<GenerateWildIdeasResult> {
    this._currentConstraint = request.constraint;
    this._currentBookType = request.bookType;
    this._currentLocale = request.bookLanguage || 'de';

    logger.debug('[GenerateWildIdeas] Starting logline generation', {
      context: 'GenerateWildIdeasUseCase',
      metadata: {
        hasConstraint: !!request.constraint,
        constraint: request.constraint,
        bookType: request.bookType,
        locale: this._currentLocale,
        model: request.model,
        temperature: 1.3,
        topP: 0.95,
      }
    });

    const baseRequest = {
      ...request,
      prompt: 'generate',
      model: request.model
    };

    const result = await super.execute(baseRequest);

    // Spread result to keep all Base Class fields
    return {
      ...result,
      loglines: result.loglines || [],
    };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string
  ): GenerateWildIdeasResult {
    logger.debug('[GenerateWildIdeas] Raw AI response', {
      context: 'GenerateWildIdeasUseCase',
      metadata: {
        rawContent: content.substring(0, 200),
        contentLength: content.length,
        bookType: this._currentBookType,
        locale: this._currentLocale,
      }
    });

    let loglines: string[] = [];

    try {
      // Sanitize content (remove markdown code blocks if present)
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanContent);

      if (Array.isArray(parsed)) {
        loglines = parsed
          .filter((line) => typeof line === 'string')
          .slice(0, 10);
      } else {
        logger.warn('[GenerateWildIdeas] Response is not an array', {
          context: 'GenerateWildIdeasUseCase',
          metadata: { parsedType: typeof parsed }
        });
      }

      if (loglines.length < 10) {
        logger.warn('[GenerateWildIdeas] Fewer than 10 loglines returned', {
          context: 'GenerateWildIdeasUseCase',
          metadata: {
            loglineCount: loglines.length,
            expected: 10,
          }
        });
      }

      logger.debug('[GenerateWildIdeas] Parsed loglines', {
        context: 'GenerateWildIdeasUseCase',
        metadata: {
          loglineCount: loglines.length,
          bookType: this._currentBookType,
          locale: this._currentLocale,
          loglines: loglines.map(l => l.substring(0, 50) + '...'),
        }
      });

    } catch (error) {
      logger.error('[GenerateWildIdeas] Failed to parse response', {
        context: 'GenerateWildIdeasUseCase',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { content: content.substring(0, 500) }
      });

      // Use localized fallback loglines
      loglines = getLocalizedFallbackLoglines(this._currentLocale, this._currentBookType);
    }

    return {
      loglines,
      model: this.modelConfig.name,
      usedPrompt,
      generatedContent: content,
    } as GenerateWildIdeasResult;
  }
}

// Export singleton instance
export const generateWildIdeasUseCase = new GenerateWildIdeasUseCase();
