/**
 * Extract Prompts Use Case (Phase 2)
 *
 * Extracts 9 prompt categories from FULL conversation (no compression).
 * Uses the complete conversation history for best quality extraction.
 * Supports multilingual output with DE/EN locales.
 *
 * Ported from Express backend.
 */

import { z } from 'zod';
import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { ConversationMessage, ExtractedPrompts } from '@/shared/types/whiteboard.types';
import type { Locale } from '@/lib/ai/schemas/types';

// Localized extract prompts
import {
  EXTRACTION_SYSTEM_MESSAGE_DE,
  buildExtractionPromptDe,
  getRoleLabelDe,
} from '@/lib/ai/prompts/de/whiteboard/extract-prompts.prompts';
import {
  EXTRACTION_SYSTEM_MESSAGE_EN,
  buildExtractionPromptEn,
  getRoleLabelEn,
} from '@/lib/ai/prompts/en/whiteboard/extract-prompts.prompts';

/**
 * Get localized system message based on locale.
 */
function getLocalizedSystemMessage(locale: Locale): string {
  return locale === 'en' ? EXTRACTION_SYSTEM_MESSAGE_EN : EXTRACTION_SYSTEM_MESSAGE_DE;
}

/**
 * Get localized extraction prompt based on locale.
 */
function getLocalizedExtractionPrompt(locale: Locale, conversationContent: string): string {
  return locale === 'en'
    ? buildExtractionPromptEn(conversationContent)
    : buildExtractionPromptDe(conversationContent);
}

/**
 * Get localized role label based on locale.
 */
function getLocalizedRoleLabel(locale: Locale, role: 'user' | 'assistant'): string {
  return locale === 'en' ? getRoleLabelEn(role) : getRoleLabelDe(role);
}

/**
 * Zod schema for validating extracted prompts
 */
export const extractedPromptsSchema = z.object({
  genrePrompt: z.string().min(10, 'genrePrompt must be at least 10 characters'),
  worldLorePrompt: z.string().min(10, 'worldLorePrompt must be at least 10 characters'),
  settingPrompt: z.string().min(10, 'settingPrompt must be at least 10 characters'),
  audiencePrompt: z.string().min(10, 'audiencePrompt must be at least 10 characters'),
  plotPrompt: z.string().min(10, 'plotPrompt must be at least 10 characters'),
  narrativePrompt: z.string().min(10, 'narrativePrompt must be at least 10 characters'),
  stylePrompt: z.string().min(10, 'stylePrompt must be at least 10 characters'),
  characterPrompts: z.array(z.string().min(10, 'Each character prompt must be at least 10 characters')).min(1, 'At least 1 character prompt required'),
  sectionPrompt: z.string().min(10, 'sectionPrompt must be at least 10 characters'),
  suggestedTitle: z.string().nullish().transform(v => {
    if (v === null || v === undefined) return undefined;
    const trimmed = v.trim();
    return trimmed === '' ? undefined : trimmed;
  }),
});

export interface ExtractPromptsRequest extends BaseAIRequest<string> {
  conversationHistory: ConversationMessage[];
  model: string;
  bookId?: string;
  bookLanguage?: Locale; // Locale for multilingual support (de/en)
}

export interface ExtractPromptsResult extends BaseAIResult {
  extractedPrompts: ExtractedPrompts;
  messagesProcessed: number;
  generatedContent: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Phase 2: Extract Prompts Use Case
 * Supports multilingual output with DE/EN locales
 */
export class ExtractPromptsUseCase extends ScribomateBaseAIUseCase<
  string,
  ExtractPromptsRequest,
  ExtractPromptsResult
> {
  readonly useCase: UseCase = 'whiteboard-extraction';

  private _currentLocale: Locale = 'de';

  protected get systemMessage(): string {
    return getLocalizedSystemMessage(this._currentLocale);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt) => prompt;
  }

  public async execute(request: ExtractPromptsRequest): Promise<ExtractPromptsResult> {
    const { conversationHistory, model, bookId } = request;
    this._currentLocale = request.bookLanguage || 'de';

    logger.info('[ExtractPrompts] Starting extraction from FULL conversation', {
      context: 'ExtractPromptsUseCase',
      metadata: {
        messageCount: conversationHistory?.length || 0,
        locale: this._currentLocale,
        model,
        bookId
      }
    });

    if (!conversationHistory || conversationHistory.length === 0) {
      throw new Error('No conversation history available for extraction.');
    }

    // Format conversation into readable content with localized labels
    const conversationContent = conversationHistory
      .map(msg => {
        const roleLabel = getLocalizedRoleLabel(this._currentLocale, msg.role);
        return `[${roleLabel}]: ${msg.content}`;
      })
      .join('\n\n');

    const extractionPrompt = getLocalizedExtractionPrompt(this._currentLocale, conversationContent);

    logger.debug('[ExtractPrompts] Calling AI for extraction', {
      context: 'ExtractPromptsUseCase',
      metadata: {
        contentLength: conversationContent.length,
        promptLength: extractionPrompt.length,
        locale: this._currentLocale,
        model
      }
    });

    const baseRequest = {
      ...request,
      prompt: extractionPrompt,
      model
    };

    const result = await super.execute(baseRequest);

    // Parse and validate response
    const extractedPrompts = this.parseAndValidate(result.generatedContent);

    logger.info('[ExtractPrompts] Extraction complete', {
      context: 'ExtractPromptsUseCase',
      metadata: {
        messagesProcessed: conversationHistory.length,
        characterCount: extractedPrompts.characterPrompts.length,
        hasSuggestedTitle: !!extractedPrompts.suggestedTitle,
        locale: this._currentLocale
      }
    });

    return {
      ...result,
      extractedPrompts,
      messagesProcessed: conversationHistory.length,
      usedPrompt: extractionPrompt,
    };
  }

  private parseAndValidate(content: string): ExtractedPrompts {
    let parsed: unknown;
    try {
      // Clean markdown code blocks if present
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      parsed = JSON.parse(cleanContent);

      // LLM sometimes returns array instead of object due to formatting errors
      // If we got an array, extract the first element (the actual prompts object)
      if (Array.isArray(parsed) && parsed.length > 0) {
        logger.warn('[ExtractPrompts] LLM returned array instead of object, extracting first element', {
          context: 'ExtractPromptsUseCase',
          metadata: { arrayLength: parsed.length }
        });
        parsed = parsed[0];
      }
    } catch (parseError) {
      logger.error('[ExtractPrompts] Failed to parse JSON response', {
        context: 'ExtractPromptsUseCase',
        metadata: {
          error: parseError instanceof Error ? parseError.message : 'Unknown parse error',
          contentPreview: content.substring(0, 200)
        }
      });
      throw new Error(`Extraction failed: Invalid JSON response from AI. ${parseError instanceof Error ? parseError.message : ''}`);
    }

    const validationResult = extractedPromptsSchema.safeParse(parsed);

    if (!validationResult.success) {
      const issues = validationResult.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
      logger.error('[ExtractPrompts] Validation failed', {
        context: 'ExtractPromptsUseCase',
        metadata: {
          error: issues,
          issues: validationResult.error.issues
        }
      });
      throw new Error(`Extraction validation failed: ${issues}`);
    }

    return validationResult.data as ExtractedPrompts;
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    _thinking?: string
  ): ExtractPromptsResult {
    return {
      extractedPrompts: {} as ExtractedPrompts,
      messagesProcessed: 0,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }
}

export const extractPromptsUseCase = new ExtractPromptsUseCase();
