// src/usecases/ai-usecases/text-improvement/create-synonym-suggestion.usecase.ts
import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { UseCase } from '@/shared/config/model-availability.config';

// New multilingual AI system imports
import { getPromptTemplate } from '@/lib/ai/prompts';
import { synonymSchema } from '@/lib/ai/schemas';
import { EntityTransformer } from '@/lib/ai/transformers/entity-transformer';
import type { Locale } from '@/lib/ai/schemas/types';

/**
 * Request interface for synonym suggestions
 * Note: model and provider are inherited from BaseAIRequest
 */
export interface CreateSynonymSuggestionRequest extends BaseAIRequest<string | object> {
  /** The text containing context for the word */
  text: string;
  /** The word to find synonyms for */
  wordToReplace: string;
  /** Optional additional context about the text style */
  context?: string;
  /** Book language for multilingual prompts */
  bookLanguage?: 'de' | 'en';
}

/**
 * Individual synonym suggestion
 */
export interface SynonymSuggestion {
  /** The suggested alternative word */
  synonym: string;
  /** Description of the word's nuance (formal, informal, etc.) */
  nuance: string;
}

/**
 * Result interface for synonym suggestions
 */
export interface CreateSynonymSuggestionResult extends BaseAIResult {
  /** Array of synonym suggestions */
  suggestions: SynonymSuggestion[];
  /** The original word that was analyzed */
  originalWord: string;
  /** Context explanation from the AI */
  contextExplanation?: string;
  /** The model used for generation */
  model: string;
  /** Token usage information */
  inputTokens?: number;
  outputTokens?: number;
  /** Cost in dollars (calculated by BaseClass from usage) */
  costDollars?: number;
  /** Usage object for BaseClass cost calculation */
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

/**
 * UseCase for generating synonym suggestions for a given word in context
 *
 * This UseCase analyzes text context and provides synonym suggestions
 * with nuance descriptions to help authors improve word variety.
 *
 * @example
 * ```typescript
 * const result = await createSynonymSuggestionUseCase.execute({
 *   text: "Das Buch war gut. Es war wirklich gut geschrieben.",
 *   wordToReplace: "gut",
 *   model: "claude-haiku-4-5-20251001"
 * });
 * // Returns: { suggestions: [{ synonym: "hervorragend", nuance: "formal" }, ...] }
 * ```
 */
export class CreateSynonymSuggestionUseCase extends ScribomateBaseAIUseCase<
  string | object,
  CreateSynonymSuggestionRequest,
  CreateSynonymSuggestionResult
> {
  readonly useCase: UseCase = 'generate-synonyms';

  /** Current locale for this request - set in execute() */
  private _currentLocale: Locale = 'de';

  /** EntityTransformer for synonym schema */
  private readonly transformer = new EntityTransformer<SynonymSuggestion[]>(synonymSchema);

  /** Default system message (will be overridden by getSystemMessage) */
  protected readonly systemMessage: string = '';

  private currentRequest?: CreateSynonymSuggestionRequest;

  // Constants for input validation
  private static readonly MAX_TEXT_LENGTH = 100000;
  private static readonly MAX_WORD_LENGTH = 100;

  /**
   * Sanitize text by removing control characters
   */
  private sanitizeText(text: string): string {
    // Remove control characters (except newlines and tabs)
    return text.replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]/g, '');
  }

  /**
   * Store request for use in other methods and capture bookLanguage
   */
  async execute(request: CreateSynonymSuggestionRequest): Promise<CreateSynonymSuggestionResult> {
    // Capture locale
    this._currentLocale = request.bookLanguage || 'de';

    // Validate required fields
    if (!request.text || request.text.length < 10) {
      throw new Error('Text must be at least 10 characters long');
    }
    if (request.text.length > CreateSynonymSuggestionUseCase.MAX_TEXT_LENGTH) {
      throw new Error(`Text too long (max ${CreateSynonymSuggestionUseCase.MAX_TEXT_LENGTH} characters)`);
    }
    if (!request.wordToReplace || request.wordToReplace.trim().length === 0) {
      throw new Error('Word to replace is required');
    }
    if (request.wordToReplace.length > CreateSynonymSuggestionUseCase.MAX_WORD_LENGTH) {
      throw new Error(`Word too long (max ${CreateSynonymSuggestionUseCase.MAX_WORD_LENGTH} characters)`);
    }

    // Sanitize inputs
    this.currentRequest = {
      ...request,
      text: this.sanitizeText(request.text),
      wordToReplace: this.sanitizeText(request.wordToReplace.trim())
    };

    logger.debug('Executing synonym suggestion', {
      context: this.constructor.name,
      metadata: {
        textLength: request.text.length,
        wordToReplace: request.wordToReplace,
        model: request.model,
        locale: this._currentLocale
      }
    });

    return super.execute(request);
  }

  /**
   * Build localized system message using prompt registry
   */
  protected override getSystemMessage(request?: CreateSynonymSuggestionRequest): string {
    const locale = request?.bookLanguage || this._currentLocale;

    try {
      const promptTemplate = getPromptTemplate('synonym', locale);
      if (promptTemplate) {
        return promptTemplate.systemMessage();
      }
    } catch (error) {
      logger.error('Failed to get synonym system message', {
        context: this.constructor.name,
        metadata: { locale, error: error instanceof Error ? error.message : 'Unknown error' }
      });
    }

    // Fallback messages
    return locale === 'de'
      ? 'Du bist ein Sprachexperte für Synonyme. Erstelle Vorschläge im JSON-Format.'
      : 'You are a language expert for synonyms. Create suggestions in JSON format.';
  }

  /**
   * Returns the template function for synonym generation
   * Uses customTemplateBuilder from prompt registry for special format
   */
  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_baseInput: string) => {
      const text = this.currentRequest?.text || '';
      const word = this.currentRequest?.wordToReplace || '';
      const additionalContext = this.currentRequest?.context;
      const locale = this._currentLocale;

      try {
        const promptTemplate = getPromptTemplate('synonym', locale);
        if (promptTemplate?.customTemplateBuilder) {
          return promptTemplate.customTemplateBuilder(text, word, additionalContext) as string;
        }
      } catch (error) {
        logger.warn('Using fallback template for synonym', {
          context: this.constructor.name,
          metadata: { locale }
        });
      }

      // Fallback template (same logic as customTemplateBuilder)
      const maxContextLength = 2000;
      let contextText = text;

      if (text.length > maxContextLength) {
        const wordIndex = text.toLowerCase().indexOf(word.toLowerCase());
        if (wordIndex !== -1) {
          const start = Math.max(0, wordIndex - maxContextLength / 2);
          const end = Math.min(text.length, wordIndex + maxContextLength / 2);
          contextText = (start > 0 ? '...' : '') + text.slice(start, end) + (end < text.length ? '...' : '');
        } else {
          contextText = text.slice(0, maxContextLength) + '...';
        }
      }

      const isDE = locale === 'de';
      let prompt = isDE
        ? `TEXT-KONTEXT:\n"""\n${contextText}\n"""\n\nWORT ZUM ERSETZEN: "${word}"`
        : `TEXT CONTEXT:\n"""\n${contextText}\n"""\n\nWORD TO REPLACE: "${word}"`;

      if (additionalContext) {
        prompt += isDE
          ? `\n\nZUSÄTZLICHER KONTEXT: ${additionalContext}`
          : `\n\nADDITIONAL CONTEXT: ${additionalContext}`;
      }

      prompt += isDE
        ? `\n\nFinde passende Synonyme oder alternative Formulierungen für "${word}" im gegebenen Textkontext.\nAntworte NUR mit validem JSON.`
        : `\n\nFind suitable synonyms or alternative phrasings for "${word}" in the given text context.\nReply ONLY with valid JSON.`;

      return prompt;
    };
  }

  /**
   * Override getFormattedUserMessage to prevent double template application
   */
  protected getFormattedUserMessage(userMessage: string): string {
    return userMessage;
  }

  /**
   * Override formatUserMessage to use our template directly
   */
  protected formatUserMessage(prompt: any): string {
    // For synonym suggestions, we always use the stored request
    // The prompt parameter is ignored since we have currentRequest
    return this.getUserTemplate()('');
  }

  /**
   * Creates the result object from AI response
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CreateSynonymSuggestionResult {
    let suggestions: SynonymSuggestion[] = [];
    let contextExplanation: string | undefined;
    const isDE = this._currentLocale === 'de';

    try {
      // Parse JSON response
      const parsed = JSON.parse(content);

      // Extract suggestions array
      if (parsed.synonyms && Array.isArray(parsed.synonyms)) {
        suggestions = parsed.synonyms
          .filter((s: any) => s.synonym && s.nuance)
          .map((s: any) => ({
            synonym: String(s.synonym).trim(),
            nuance: String(s.nuance).trim()
          }))
          .slice(0, 5); // Limit to 5 suggestions
      }

      // Extract context explanation if present
      if (parsed.context) {
        contextExplanation = String(parsed.context);
      }

      logger.debug('Synonym suggestions parsed successfully', {
        context: this.constructor.name,
        metadata: {
          suggestionCount: suggestions.length,
          originalWord: this.currentRequest?.wordToReplace,
          locale: this._currentLocale
        }
      });

    } catch (error) {
      logger.error('Failed to parse synonym response', {
        context: this.constructor.name,
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { content: content.substring(0, 200) }
      });

      // Provide fallback empty suggestions
      suggestions = [];
    }

    return {
      generatedContent: content,
      suggestions,
      originalWord: this.currentRequest?.wordToReplace || '',
      contextExplanation,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

// Export singleton instance
export const createSynonymSuggestionUseCase = new CreateSynonymSuggestionUseCase();
