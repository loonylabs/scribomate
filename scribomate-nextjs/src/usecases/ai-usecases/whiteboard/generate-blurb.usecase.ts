/**
 * Generate Blurb Use Case
 *
 * Generates a book back cover text (Klappentext) from conversation history.
 * Lightweight, can be triggered anytime during ideation.
 *
 * @module usecases/ai-usecases/whiteboard/generate-blurb.usecase
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import { ConversationMessage } from '@/shared/types/whiteboard.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { BookType } from '@/shared/config/book-types.config';

// Import localized prompts
import {
  getBlurbSystemMessageDe,
  getBlurbUserMessageDe,
  getFallbackBlurbDe,
} from '@/lib/ai/prompts/de/whiteboard/generate-blurb.prompts';
import {
  getBlurbSystemMessageEn,
  getBlurbUserMessageEn,
  getFallbackBlurbEn,
} from '@/lib/ai/prompts/en/whiteboard/generate-blurb.prompts';

/**
 * Blurb result structure
 */
export interface BlurbData {
  /** Full blurb text (150-250 words) */
  blurb: string;
  /** Suggested book title (max 50 characters) */
  suggestedTitle: string;
  /** First attention-grabbing sentence */
  hook: string;
  /** The central question of the story */
  centralQuestion: string;
  /** Genre phrase like "A gripping novel about..." */
  genrePhrase: string;
}

/**
 * Request interface for GenerateBlurbUseCase
 */
export interface GenerateBlurbRequest extends BaseAIRequest<string> {
  /** Conversation history from whiteboard */
  conversationHistory: ConversationMessage[];
  /** Locale for multilingual support */
  bookLanguage?: Locale;
  /** Book type for tailored output */
  bookType?: BookType;
  /** Model to use */
  model: string;
}

/**
 * Result interface for GenerateBlurbUseCase
 */
export interface GenerateBlurbResult extends BaseAIResult {
  /** Generated blurb data */
  blurb: BlurbData;
  /** Raw AI response */
  generatedContent: string;
  /** Model used */
  model: string;
  /** Prompt used */
  usedPrompt: string;
  /** Token counts */
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Generate Blurb Use Case
 *
 * Creates an engaging book blurb from whiteboard conversation.
 */
export class GenerateBlurbUseCase extends ScribomateBaseAIUseCase<
  string,
  GenerateBlurbRequest,
  GenerateBlurbResult
> {
  readonly useCase: UseCase = 'whiteboard-blurb';

  private _currentLocale: Locale = 'de';
  private _currentBookType?: BookType;
  private _blurbRequest?: GenerateBlurbRequest;

  protected get systemMessage(): string {
    return this._currentLocale === 'en'
      ? getBlurbSystemMessageEn(this._currentBookType)
      : getBlurbSystemMessageDe(this._currentBookType);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_: string) => {
      if (!this._blurbRequest) {
        return 'Generate a blurb for the story.';
      }

      const conversationSummary = this._formatConversationHistory(
        this._blurbRequest.conversationHistory
      );

      return this._currentLocale === 'en'
        ? getBlurbUserMessageEn(conversationSummary)
        : getBlurbUserMessageDe(conversationSummary);
    };
  }

  public async execute(request: GenerateBlurbRequest): Promise<GenerateBlurbResult> {
    this._blurbRequest = request;
    this._currentLocale = request.bookLanguage || 'de';
    this._currentBookType = request.bookType;

    logger.info('[GenerateBlurb] Starting blurb generation', {
      context: 'GenerateBlurbUseCase',
      metadata: {
        locale: this._currentLocale,
        bookType: this._currentBookType || 'none',
        messageCount: request.conversationHistory?.length || 0,
        model: request.model,
      },
    });

    const baseRequest = {
      ...request,
      prompt: 'generate-blurb',
    };

    return super.execute(baseRequest);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): GenerateBlurbResult {
    let blurbData: BlurbData;

    logger.debug('[GenerateBlurb] Raw AI response', {
      context: 'GenerateBlurbUseCase',
      metadata: {
        rawContent: content.substring(0, 500),
        hasThinking: !!thinking,
      },
    });

    try {
      // Clean JSON from markdown code blocks
      const cleanContent = content.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanContent);

      // Validate required fields
      if (!parsed.blurb || typeof parsed.blurb !== 'string') {
        throw new Error('Missing or invalid blurb field');
      }

      blurbData = {
        blurb: parsed.blurb,
        suggestedTitle: parsed.suggestedTitle || '',
        hook: parsed.hook || this._extractHook(parsed.blurb),
        centralQuestion: parsed.centralQuestion || '',
        genrePhrase: parsed.genrePhrase || '',
      };

      logger.info('[GenerateBlurb] Successfully parsed blurb', {
        context: 'GenerateBlurbUseCase',
        metadata: {
          blurbLength: blurbData.blurb.length,
          hasSuggestedTitle: !!blurbData.suggestedTitle,
          hasHook: !!blurbData.hook,
          hasCentralQuestion: !!blurbData.centralQuestion,
        },
      });
    } catch (error) {
      logger.error('[GenerateBlurb] Failed to parse response', {
        context: 'GenerateBlurbUseCase',
        metadata: {
          content: content.substring(0, 200),
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      });

      // Return localized fallback
      blurbData = this._currentLocale === 'en'
        ? getFallbackBlurbEn()
        : getFallbackBlurbDe();
    }

    return {
      blurb: blurbData,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
    };
  }

  /**
   * Format conversation history for prompt
   */
  private _formatConversationHistory(history: ConversationMessage[]): string {
    if (!history || history.length === 0) {
      return 'No conversation history available.';
    }

    return history
      .map((msg) => {
        const role = msg.role === 'user' ? 'Nutzer' : 'Assistent';
        return `${role}: ${msg.content}`;
      })
      .join('\n\n');
  }

  /**
   * Extract first sentence as hook if not provided
   */
  private _extractHook(blurb: string): string {
    const firstSentence = blurb.match(/^[^.!?]+[.!?]/);
    return firstSentence ? firstSentence[0] : blurb.substring(0, 100);
  }
}

export const generateBlurbUseCase = new GenerateBlurbUseCase();
