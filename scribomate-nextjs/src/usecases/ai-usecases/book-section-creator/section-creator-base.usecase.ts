/**
 * SectionCreatorBaseUseCase
 *
 * Base class for all Section Creator use cases (Beats, Drafts, Critique, Summary, Rewrite).
 * Extends EntityCreatorBaseUseCase with Section Creator specific patterns.
 *
 * Hierarchy:
 * ScribomateBaseAIUseCase
 *   ↓
 * EntityCreatorBaseUseCase (shared patterns)
 *   ↓
 * SectionCreatorBaseUseCase (THIS - Section Creator specific)
 *   ↓
 * Concrete use cases (Beats, Drafts, Critique, Summary, Rewrite)
 *
 * Section Creator Specifics:
 * - Object prompts with complex context structures
 * - formatContext() extracts context from request objects
 * - Uses BookContextRequestParser via `this.contextParser` (centralized access)
 */
import { EntityCreatorBaseUseCase, type BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { BookContextRequestParser } from '@/shared/utils/request-parser/BookContextRequestParser';
import { SECTION_WIZARD_EXEC_CONFIG, type SectionWizardUseCase } from '@/shared/config/usecase.config.section-wizard';
import type { SimpleTier } from '@/shared/types/model-config.types';
import type { UseCase } from '@/shared/config/model-availability.config';

/**
 * Base request interface for all Section Creator use cases.
 * Extends BaseEntityCreatorRequest with section-specific fields.
 */
export interface BaseSectionCreatorRequest extends BaseEntityCreatorRequest {
  currentSectionIndex?: number;
  sections?: any[];
  characters?: any[];
  // BookSections from SectionContext (cnt_book_sections) - for previous section content
  bookSections?: any[];
}

/**
 * Abstract base class for Section Creator use cases.
 *
 * Subclasses must implement:
 * - getEntityName(): The prompt entity name ('beats', 'drafts', etc.)
 * - formatContext(): Use-case specific context extraction
 * - createResult(): Use-case specific response parsing
 * - getFallbackSystemMessage(): Locale-aware fallback system message
 */
export abstract class SectionCreatorBaseUseCase<
  TRequest extends BaseSectionCreatorRequest,
  TResult extends BaseAIResult
> extends EntityCreatorBaseUseCase<TRequest, TResult> {

  /**
   * Centralized access to BookContextRequestParser for all child use cases.
   * Use `this.contextParser` instead of dynamic require() in formatContext().
   * This pattern matches BookCreatorBaseUseCase for consistency.
   */
  protected readonly contextParser = BookContextRequestParser;

  /**
   * Abstract: Format context for the specific use case.
   * Called by formatUserMessage() when prompt is an object.
   * Returns raw context string WITHOUT template.
   */
  protected abstract formatContext(request: TRequest): string;

  /**
   * Pattern C: Return RAW context without template.
   * Template is applied by getFormattedUserMessage() in parent class.
   *
   * Section Creator uses object prompts that need context extraction.
   */
  protected formatUserMessage(prompt: any): string {
    if (typeof prompt === 'string') {
      // Legacy string format - return as-is
      return prompt;
    }
    // Delegate to use-case specific context formatting
    return this.formatContext(this.currentRequest!);
  }

  // Domain exec config overrides — look up values from SECTION_WIZARD_EXEC_CONFIG
  // keyed by this.useCase. Each concrete subclass must define its useCase property.

  protected override getUseCaseMaxTokens(): number {
    return SECTION_WIZARD_EXEC_CONFIG[this.useCase as SectionWizardUseCase]?.maxTokens ?? super.getUseCaseMaxTokens();
  }

  protected override getUseCaseRetries(): number {
    return SECTION_WIZARD_EXEC_CONFIG[this.useCase as SectionWizardUseCase]?.retries ?? super.getUseCaseRetries();
  }

  protected override getUseCaseRetryTier(): SimpleTier | undefined {
    return SECTION_WIZARD_EXEC_CONFIG[this.useCase as SectionWizardUseCase]?.retryTier;
  }
}

// Re-export from parent for convenience
export type { Locale, BaseEntityCreatorRequest } from '../base/entity-creator-base.usecase';
