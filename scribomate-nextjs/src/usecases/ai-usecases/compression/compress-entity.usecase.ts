// src/usecases/ai-usecases/compression/compress-entity.usecase.ts
import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { ResponseProcessingOptions } from '@loonylabs/llm-middleware';
import { logger } from '@/lib/logging';
import { CompressionLevel } from '@/shared/utils/FlatFormatter/presets/CompressionPresets';
import type { Locale } from '@/lib/ai/schemas/types';
import type { UseCase } from '@/shared/config/model-availability.config';

// Localized compression prompts
import {
  getCompressionSystemMessageDe,
  buildCompressionPromptDe,
} from '@/lib/ai/prompts/de/compression/compress-entity.prompts';
import {
  getCompressionSystemMessageEn,
  buildCompressionPromptEn,
} from '@/lib/ai/prompts/en/compression/compress-entity.prompts';

/**
 * Get localized system message based on compression level and locale.
 */
function getLocalizedSystemMessage(level: CompressionLevel, locale: Locale): string {
  return locale === 'en'
    ? getCompressionSystemMessageEn(level)
    : getCompressionSystemMessageDe(level);
}

/**
 * Build localized compression prompt based on locale.
 */
function buildLocalizedCompressionPrompt(
  entityType: string,
  entityData: unknown,
  level: CompressionLevel,
  locale: Locale
): string {
  return locale === 'en'
    ? buildCompressionPromptEn(entityType, entityData, level)
    : buildCompressionPromptDe(entityType, entityData, level);
}

/**
 * Interface for the compression request
 */
export interface CompressEntityRequest extends BaseAIRequest<string> {
  prompt: string; // Will contain the full compression request
  entityType: string;
  entityData: any;
  compressionLevel: CompressionLevel;
  model?: string; // ✅ Optional model from user selection
  scribomateBookData?: any; // ✅ Book context
  bookLanguage?: Locale; // ✅ Locale for multilingual support (de/en)
}

/**
 * Interface for the compression result
 */
export interface CompressEntityResult extends BaseAIResult {
  generatedContent: string;
  compressed: string;
  originalSize: number;
  compressedSize: number;
  reductionPercentage: number;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

/**
 * Use case for compressing entity data using AI
 *
 * Supports multilingual compression with DE/EN locales.
 * Uses level-specific system messages and localized user prompts.
 */
export class CompressEntityUseCase extends ScribomateBaseAIUseCase<
  string,
  CompressEntityRequest,
  CompressEntityResult
> {
  readonly useCase: UseCase = 'generate-compression';

  // System message is set dynamically based on compression level and locale
  protected systemMessage: string = '';

  // Store current request data for metrics calculation
  private _currentEntityData: any = null;
  private _currentCompressionLevel: CompressionLevel = 'mid';
  private _currentLocale: Locale = 'de';

  /**
   * Override to build entity-specific user message
   */
  protected getUserTemplate(): (formattedPrompt: string) => string {
    // This will be called with the formatted prompt from formatUserMessage
    return (formattedPrompt: string) => formattedPrompt;
  }

  /**
   * Override formatUserMessage to build entity-specific compression prompt with FlatFormatter.
   * Uses localized prompts based on bookLanguage.
   */
  protected formatUserMessage(prompt: any): string {
    // Handle both string prompts and object prompts
    let request: CompressEntityRequest;

    if (typeof prompt === 'string') {
      // Should not happen in normal flow, but handle gracefully
      logger.warn('CompressEntityUseCase received string prompt, expected object', {
        context: this.constructor.name
      });
      return prompt;
    }

    // Extract request data
    request = prompt as CompressEntityRequest;

    const { entityType, entityData, compressionLevel } = request;
    const locale = this._currentLocale;

    // Build prompt using localized FlatFormatter-based approach
    try {
      return buildLocalizedCompressionPrompt(entityType, entityData, compressionLevel, locale);
    } catch (error) {
      logger.error('Error building compression prompt with FlatFormatter', {
        context: this.constructor.name,
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { entityType, compressionLevel, locale }
      });

      // Fallback to simple text representation (localized)
      const fallbackText = locale === 'en'
        ? `Compress this ${entityType} data at Level ${compressionLevel}:\n${JSON.stringify(entityData, null, 2)}\n\nOutput only the compressed text.`
        : `Komprimiere diese ${entityType}-Daten auf Level ${compressionLevel}:\n${JSON.stringify(entityData, null, 2)}\n\nGib nur den komprimierten Text aus.`;
      return fallbackText;
    }
  }

  /**
   * Override execute to validate compression-specific request and set level-specific system message.
   * Uses localized system messages based on bookLanguage.
   */
  public async execute(request: CompressEntityRequest): Promise<CompressEntityResult> {
    // Validate compression-specific fields
    if (!request.entityType) {
      throw new Error('entityType is required for compression');
    }
    if (!request.entityData) {
      throw new Error('entityData is required for compression');
    }
    if (!request.compressionLevel) {
      throw new Error('compressionLevel is required for compression');
    }

    // Validate compression level
    const validLevels: CompressionLevel[] = ['low', 'mid', 'high'];
    if (!validLevels.includes(request.compressionLevel)) {
      throw new Error(`Invalid compression level: ${request.compressionLevel}. Must be one of: ${validLevels.join(', ')}`);
    }

    // Store entity data, level, and locale for use in formatUserMessage and createResult
    this._currentEntityData = request.entityData;
    this._currentCompressionLevel = request.compressionLevel;
    this._currentLocale = request.bookLanguage || 'de';

    // Set level-specific and locale-specific system message
    this.systemMessage = getLocalizedSystemMessage(request.compressionLevel, this._currentLocale);

    logger.info('Compressing entity', {
      context: this.constructor.name,
      metadata: {
        entityType: request.entityType,
        compressionLevel: request.compressionLevel,
        locale: this._currentLocale,
        model: request.model || 'default',
        dataSize: JSON.stringify(request.entityData).length
      }
    });

    // Add prompt field for library validation
    const enrichedRequest = {
      ...request,
      prompt: request as unknown as string
    };

    return super.execute(enrichedRequest as CompressEntityRequest);
  }

  /**
   * Configure response processing for plain text compression responses
   *
   * Uses the new ResponseProcessingOptions from @loonylabs/llm-middleware v2.8.0
   * to skip JSON validation/cleaning while keeping think tag and markdown extraction.
   *
   * @since 2.8.0 - Uses library's configurable response processing
   */
  protected getResponseProcessingOptions(): ResponseProcessingOptions {
    const options = {
      extractThinkTags: true,     // YES: Extract <think> tags if LLM uses them
      extractMarkdown: true,      // YES: Extract from markdown blocks if present
      validateJson: false,        // NO: Skip JSON validation (we expect plain text)
      cleanJson: false           // NO: Skip JSON cleaning (would truncate text)
    };

    // DEBUG: Log to verify method is called
    logger.info('[CompressEntityUseCase] getResponseProcessingOptions() called', {
      context: this.constructor.name,
      metadata: { options }
    });

    return options;
  }

  /**
   * Create result with compression metrics
   */
  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): CompressEntityResult {
    const compressed = content.trim();

    // Calculate sizes and reduction
    const originalSize = this._currentEntityData ? JSON.stringify(this._currentEntityData).length : 0;
    const compressedSize = compressed.length;
    const reductionPercentage = originalSize > 0
      ? Math.round(((originalSize - compressedSize) / originalSize) * 100)
      : 0;

    logger.info('Compression completed', {
      context: this.constructor.name,
      metadata: {
        originalSize,
        compressedSize,
        reductionPercentage: `${reductionPercentage}%`
      }
    });

    return {
      generatedContent: content,
      compressed,
      originalSize,
      compressedSize,
      reductionPercentage,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const compressEntityUseCase = new CompressEntityUseCase();
