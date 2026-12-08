/**
 * AI Request Types - Central Type Definitions
 *
 * Two-tier interface system for type-safe AI request parameters:
 *
 * TIER 1: CoreAIRequestParams
 *   - Base parameters for ALL AI requests (model, temperature, reasoningEffort)
 *   - Use for generic AI operations not tied to book context
 *
 * TIER 2: BookAIRequestParams extends CoreAIRequestParams
 *   - Adds book-specific parameters (bookLanguage, bookId, bookType)
 *   - Use for all Scribomate book-related AI operations
 *
 * These interfaces ensure that:
 * 1. All AI parameters are consistently passed through the entire chain
 * 2. TypeScript catches missing parameters at compile time
 * 3. New parameters can be added centrally without updating each service
 *
 * @example
 * // Service method using BookAIRequestParams
 * async extractPrompts(
 *   bookId: string,
 *   params: BookAIRequestParams
 * ): Promise<ExtractPromptsResponse>
 */

import type { ReasoningEffort, TemperaturePreset } from './model-config.types';
import type { Locale } from '@/lib/ai/schemas/types';
import type { BookType } from '@/shared/config/book-types.config';

// =============================================================================
// TIER 1: Core AI Request Parameters (for ALL AI requests)
// =============================================================================

/**
 * Core AI request parameters required for any AI operation.
 *
 * These are the fundamental parameters that control model behavior
 * and should be present in every AI request.
 *
 * Note: All fields are optional at the type level because:
 * - model: resolved from user preferences or defaults
 * - temperaturePreset: resolved to float by API route
 * - reasoningEffort: resolved with intelligent defaults by API route
 *
 * The API route factories ensure these are always resolved before
 * reaching the UseCase layer.
 */
export interface CoreAIRequestParams {
  /**
   * AI model to use for this request.
   * Examples: "claude-sonnet-4-5-20250902", "gemini-2.5-flash"
   */
  model?: string;

  /**
   * Temperature preset for creativity control.
   * Resolved to actual float value (0.0-2.0) by API route.
   * - balanced: ~0.7 (consistent, focused)
   * - creative: ~1.0 (more varied)
   * - wild: ~1.3 (maximum creativity)
   */
  temperaturePreset?: TemperaturePreset;

  /**
   * Reasoning effort for AI thinking strength.
   * Controls how much "thinking" the model does before responding.
   * - none: No extended thinking (fastest, cheapest)
   * - low: Quick analysis
   * - medium: Balanced thinking (default if model supports it)
   * - high: Deep, thorough reasoning (slowest, most expensive)
   */
  reasoningEffort?: ReasoningEffort;
}

// =============================================================================
// TIER 2: Book AI Request Parameters (extends Core)
// =============================================================================

/**
 * Book-specific AI request parameters.
 *
 * Extends CoreAIRequestParams with book context information.
 * Used by all Scribomate book-related AI operations including:
 * - Book Creator (genre, character, setting, plot, etc.)
 * - Section Creator (beats, drafts, critique, rewrite)
 * - Whiteboard (conversation, extraction, prompts)
 * - Story Spark (concept, section generation)
 */
export interface BookAIRequestParams extends CoreAIRequestParams {
  /**
   * Book language for localized AI responses.
   * Controls prompt language and response formatting.
   */
  bookLanguage?: Locale;

  /**
   * Book ID for quota tracking and context persistence.
   * Links AI operations to a specific book.
   */
  bookId?: string;

  /**
   * Book type for domain-specific AI guidance.
   * Tailors prompts and responses to the target audience.
   * - childrens_book: Age-appropriate content and vocabulary
   * - young_adult: Teen-focused themes and complexity
   * - novel: Adult fiction conventions
   */
  bookType?: BookType;
}

// =============================================================================
// Helper Types
// =============================================================================

/**
 * Resolved AI parameters after API route processing.
 *
 * This interface represents the parameters AFTER resolution:
 * - model: Always present (resolved from user settings or defaults)
 * - temperature: Float value (resolved from preset)
 * - reasoningEffort: Resolved with intelligent defaults based on model
 *
 * Used internally by UseCase execute() methods.
 */
export interface ResolvedAIParams {
  /** Resolved model name */
  model: string;

  /** Resolved temperature as float (0.0-2.0) */
  temperature: number;

  /** Resolved reasoning effort (or undefined if model doesn't support it) */
  reasoningEffort?: ReasoningEffort;
}

/**
 * Resolved book AI parameters after API route processing.
 */
export interface ResolvedBookAIParams extends ResolvedAIParams {
  /** Resolved locale */
  bookLanguage: Locale;

  /** Book ID if provided */
  bookId?: string;

  /** Book type if provided */
  bookType?: BookType;
}

// =============================================================================
// Type Guards
// =============================================================================

/**
 * Check if params include book-specific fields
 */
export function isBookAIRequestParams(
  params: CoreAIRequestParams
): params is BookAIRequestParams {
  return 'bookLanguage' in params || 'bookId' in params || 'bookType' in params;
}

/**
 * Check if params have a model specified
 */
export function hasModel(params: CoreAIRequestParams): params is CoreAIRequestParams & { model: string } {
  return typeof params.model === 'string' && params.model.length > 0;
}

/**
 * Check if reasoning effort is explicitly set (not undefined)
 */
export function hasExplicitReasoningEffort(
  params: CoreAIRequestParams
): params is CoreAIRequestParams & { reasoningEffort: ReasoningEffort } {
  return params.reasoningEffort !== undefined;
}
