/**
 * Prompt Builder Service for constructing localized AI prompts.
 *
 * This service combines entity schemas with locale-specific prompt templates
 * to generate complete prompts for AI requests.
 *
 * @module lib/ai/services/prompt-builder.service
 */

import { Locale, EntitySchema } from '../schemas/types';
import {
  PromptTemplate,
  PromptRegistry,
  PromptBuildOptions,
  BuiltPrompt,
  PromptMetadata,
  getJsonFormattingText,
} from '../prompts/types';
import { EntityTransformer } from '../transformers/entity-transformer';
import { BookType } from '@/shared/config/book-types.config';
import { logger } from '@/lib/logging';

// Import registries from centralized locations
import { schemasRegistry } from '../schemas';
import { promptRegistries as importedPromptRegistries } from '../prompts';

/**
 * Prompt registries for each locale.
 * Initialized from the centralized prompt registry.
 */
const promptRegistries: Record<Locale, PromptRegistry> = importedPromptRegistries;

/**
 * Schema registry for entity lookups.
 * Initialized from the centralized schema registry.
 */
const schemaRegistry: Record<string, EntitySchema> = schemasRegistry;

/**
 * Register a prompt template for an entity and locale.
 *
 * @param entityName - The entity name (e.g., 'genre')
 * @param locale - The locale for this template
 * @param template - The prompt template
 */
export function registerPromptTemplate(
  entityName: string,
  locale: Locale,
  template: PromptTemplate
): void {
  promptRegistries[locale][entityName] = template;
}

/**
 * Register an entity schema.
 *
 * @param schema - The entity schema to register
 */
export function registerSchema(schema: EntitySchema): void {
  schemaRegistry[schema.name] = schema;
}

/**
 * Service for building complete AI prompts.
 */
export class PromptBuilderService {
  /**
   * Build complete prompt for an AI request.
   *
   * @param options - Build options including entity, locale, and user input
   * @returns Complete system and user messages
   *
   * @example
   * ```typescript
   * const { systemMessage, userMessage } = PromptBuilderService.buildPrompt({
   *   entityName: 'genre',
   *   locale: 'de',
   *   userInput: 'Fantasy mit Drachen',
   *   bookType: BookType.Roman
   * });
   * ```
   */
  static buildPrompt(options: PromptBuildOptions): BuiltPrompt {
    const { entityName, locale, userInput, bookType, contextMetadata } = options;

    // Get prompt template for locale
    const promptTemplate = this.getPromptTemplate(entityName, locale);

    // Get schema for JSON structure
    const schema = this.getSchema(entityName);

    // Create transformer for JSON schema generation
    const transformer = new EntityTransformer(schema);

    // Build system message with JSON schema
    const jsonSchema = transformer.generateJsonSchema(locale);
    let systemMessageBase = promptTemplate.systemMessage(bookType);

    // Apply context guidance to system message if available
    if (contextMetadata && promptTemplate.contextGuidance?.systemMessage) {
      const contextGuidance = promptTemplate.contextGuidance.systemMessage(contextMetadata);
      if (contextGuidance.trim()) {
        systemMessageBase += '\n\n' + contextGuidance;
      }
    }

    const systemMessage = this.buildSystemMessage(
      systemMessageBase,
      jsonSchema,
      locale
    );

    // Build user message
    let userMessage = promptTemplate.userTemplate(userInput);

    // Apply context guidance to user message if available
    if (contextMetadata && promptTemplate.contextGuidance?.userMessage) {
      const contextGuidance = promptTemplate.contextGuidance.userMessage(contextMetadata);
      if (contextGuidance.trim()) {
        userMessage += '\n\n' + contextGuidance;
      }
    }

    return { systemMessage, userMessage };
  }

  /**
   * Build prompt with existing context included.
   * Used when the AI needs to consider existing book data.
   *
   * @param options - Build options
   * @param existingData - Existing entity data to include as context
   * @returns Complete prompts with context
   */
  static buildPromptWithContext<T>(
    options: PromptBuildOptions,
    existingData: T
  ): BuiltPrompt {
    const { entityName, locale, userInput, bookType } = options;

    // Get prompt template and schema
    const promptTemplate = this.getPromptTemplate(entityName, locale);
    const schema = this.getSchema(entityName);

    // Create transformer
    const transformer = new EntityTransformer<T>(schema);

    // Transform existing data to LLM format
    const contextInLLMFormat = transformer.toLLM(existingData, locale);

    // Build system message with context
    const jsonSchema = transformer.generateJsonSchema(locale);
    const contextSection = this.buildContextSection(contextInLLMFormat, locale);

    const systemMessage = this.buildSystemMessage(
      promptTemplate.systemMessage(bookType),
      jsonSchema,
      locale,
      contextSection
    );

    // Build user message
    const userMessage = promptTemplate.userTemplate(userInput);

    return { systemMessage, userMessage };
  }

  /**
   * Get metadata about a prompt for debugging/logging.
   */
  static getPromptMetadata(options: PromptBuildOptions): PromptMetadata {
    const { entityName, locale, bookType } = options;
    const promptTemplate = this.getPromptTemplate(entityName, locale);

    const built = this.buildPrompt(options);

    return {
      entityName,
      locale,
      bookType,
      hasBookTypeGuidance: !!promptTemplate.bookTypeGuidance,
      systemMessageLength: built.systemMessage.length,
      userMessageLength: built.userMessage.length,
    };
  }

  /**
   * Check if a prompt template exists for an entity and locale.
   */
  static hasPromptTemplate(entityName: string, locale: Locale): boolean {
    return entityName in promptRegistries[locale];
  }

  /**
   * Check if a schema exists for an entity.
   */
  static hasSchema(entityName: string): boolean {
    return entityName in schemaRegistry;
  }

  /**
   * Get all registered entity names.
   */
  static getRegisteredEntities(): string[] {
    return Object.keys(schemaRegistry);
  }

  /**
   * Get the schema for an entity.
   */
  static getEntitySchema(entityName: string): EntitySchema | undefined {
    return schemaRegistry[entityName];
  }

  // ─────────────────────────────────────────────────────────────────
  // Private: Template and Schema Retrieval
  // ─────────────────────────────────────────────────────────────────

  private static getPromptTemplate(entityName: string, locale: Locale): PromptTemplate {
    const registry = promptRegistries[locale];
    const template = registry[entityName];

    if (!template) {
      // Fallback to German if locale not available
      const fallback = promptRegistries.de[entityName];
      if (!fallback) {
        throw new Error(`No prompt template found for entity: ${entityName}`);
      }
      logger.warn('Prompt template not found, falling back to German', {
        context: 'PromptBuilderService',
        metadata: { locale, entityName },
      });
      return fallback;
    }

    return template;
  }

  private static getSchema(entityName: string): EntitySchema {
    const schema = schemaRegistry[entityName];
    if (!schema) {
      throw new Error(`No schema found for entity: ${entityName}`);
    }
    return schema;
  }

  // ─────────────────────────────────────────────────────────────────
  // Private: Message Building
  // ─────────────────────────────────────────────────────────────────

  private static buildSystemMessage(
    basePrompt: string,
    jsonSchema: string,
    locale: Locale,
    contextSection?: string
  ): string {
    const jsonInstruction = locale === 'de'
      ? 'Halte dich strikt an folgende JSON Struktur:'
      : 'Strictly follow this JSON structure:';

    const formattingRules = getJsonFormattingText(locale);

    let message = `${basePrompt.trim()}

${jsonInstruction}
${jsonSchema}

${formattingRules}`;

    if (contextSection) {
      message = `${message}

${contextSection}`;
    }

    return message;
  }

  private static buildContextSection(context: unknown, locale: Locale): string {
    const contextJson = JSON.stringify(context, null, 2);

    const header = locale === 'de'
      ? 'BESTEHENDER KONTEXT (berücksichtige diese Informationen):'
      : 'EXISTING CONTEXT (consider this information):';

    return `${header}
${contextJson}`;
  }
}

/**
 * Helper function to initialize all prompts and schemas.
 * Called during application bootstrap.
 */
export async function initializePromptSystem(): Promise<void> {
  // This will be populated with dynamic imports as schemas and prompts are added
  // For now, this is a placeholder for the initialization logic

  logger.debug('Initializing prompt system...', { context: 'PromptBuilderService' });

  // Schemas will be registered via registerSchema()
  // Prompts will be registered via registerPromptTemplate()

  logger.debug('Prompt system initialized', { context: 'PromptBuilderService' });
}

/**
 * Export for direct access to registries (for testing/debugging).
 */
export const _internal = {
  promptRegistries,
  schemaRegistry,
};
