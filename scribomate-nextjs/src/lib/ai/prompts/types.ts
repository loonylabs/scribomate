/**
 * Type definitions for localized prompt templates.
 *
 * This module defines the structure for prompt templates that
 * can be used across different locales with consistent interfaces.
 *
 * @module lib/ai/prompts/types
 */

import { BookType } from '@/shared/config/book-types.config';

/**
 * Metadata about which book entities exist in the current context.
 * Used for conditional prompt composition.
 *
 * @example
 * ```typescript
 * const metadata: BookContextMetadata = {
 *   hasGenre: true,
 *   hasCharacters: true,
 *   hasPlot: false,
 *   characterCount: 3
 * };
 * ```
 */
export interface BookContextMetadata {
  hasGenre: boolean;
  hasSetting: boolean;
  hasPlot: boolean;
  hasCharacters: boolean;
  hasNarrative: boolean;
  hasStyle: boolean;
  hasAudience: boolean;
  characterCount?: number;
}

/**
 * Builder function for context-based guidance.
 * Returns additional prompt text based on what entities exist in the book context.
 *
 * @param context - Metadata about which entities are present
 * @returns Conditional guidance text (can be empty string if no guidance needed)
 *
 * @example
 * ```typescript
 * const guidanceBuilder: ContextGuidanceBuilder = (context) => {
 *   if (context.hasCharacters) {
 *     return 'Use the existing characters in your plot design.';
 *   }
 *   return '';
 * };
 * ```
 */
export type ContextGuidanceBuilder = (context: BookContextMetadata) => string;

/**
 * Template for generating AI prompts.
 *
 * Each entity has locale-specific prompt templates that define:
 * - System message (AI behavior instructions)
 * - User message template
 * - Book-type specific guidance
 */
export interface PromptTemplate {
  /**
   * Generates the system message for the AI.
   * This defines the AI's role, behavior, and output expectations.
   *
   * @param bookType - Optional book type for specialized guidance
   * @returns The complete system message string
   */
  systemMessage: (bookType?: BookType) => string;

  /**
   * Generates the user message from user input.
   * This is the actual request sent to the AI.
   *
   * @param input - The user's input/instruction
   * @returns The formatted user message
   */
  userTemplate: (input: string) => string;

  /**
   * Optional book-type specific additions to prompts.
   * These are appended to the system message when a book type is specified.
   */
  bookTypeGuidance?: Record<BookType, string>;

  /**
   * Optional context-based conditional guidance.
   * Allows prompts to adapt based on which book entities are present.
   *
   * Pattern similar to bookTypeGuidance but conditional on book context.
   *
   * @example
   * ```typescript
   * contextGuidance: {
   *   userMessage: (context) => {
   *     if (context.hasCharacters) {
   *       return 'Create plots that provide arcs for existing characters.';
   *     }
   *     return '';
   *   }
   * }
   * ```
   */
  contextGuidance?: {
    /** Guidance appended to user message based on context */
    userMessage?: ContextGuidanceBuilder;
    /** Guidance appended to system message based on context */
    systemMessage?: ContextGuidanceBuilder;
  };

  /**
   * Optional custom template builder for special use cases that need
   * multiple parameters (e.g., synonym suggestions with text + word + context).
   *
   * @param args - Variable arguments specific to the use case
   * @returns The formatted user message
   */
  customTemplateBuilder?: (...args: unknown[]) => string;
}

/**
 * Registry mapping entity names to their prompt templates.
 */
export interface PromptRegistry {
  [entityName: string]: PromptTemplate;
}

/**
 * Locale-specific prompt registries.
 */
export interface LocalePromptRegistries {
  de: PromptRegistry;
  en: PromptRegistry;
}

/**
 * Options for building a complete prompt.
 */
export interface PromptBuildOptions {
  /**
   * The entity type to generate prompts for.
   * @example 'genre', 'character', 'setting'
   */
  entityName: string;

  /**
   * The locale for prompt generation.
   */
  locale: 'de' | 'en';

  /**
   * The user's input/instruction.
   */
  userInput: string;

  /**
   * Optional book type for specialized guidance.
   */
  bookType?: BookType;

  /**
   * Optional existing context to include in prompts.
   */
  existingContext?: Record<string, unknown>;

  /**
   * Optional book context metadata for conditional prompt guidance.
   * When provided, prompts can adapt based on which entities are present.
   *
   * @example
   * ```typescript
   * contextMetadata: {
   *   hasCharacters: true,
   *   hasPlot: false,
   *   characterCount: 2
   * }
   * ```
   */
  contextMetadata?: BookContextMetadata;
}

/**
 * Result of building a complete prompt.
 */
export interface BuiltPrompt {
  /**
   * The complete system message including JSON schema.
   */
  systemMessage: string;

  /**
   * The complete user message.
   */
  userMessage: string;
}

/**
 * Metadata about a prompt template for debugging/logging.
 */
export interface PromptMetadata {
  entityName: string;
  locale: 'de' | 'en';
  bookType?: BookType;
  hasBookTypeGuidance: boolean;
  systemMessageLength: number;
  userMessageLength: number;
}

/**
 * JSON formatting rules for different locales.
 */
export interface JsonFormattingRules {
  /**
   * Instruction text for JSON structure adherence.
   */
  structureInstruction: string;

  /**
   * Validation rules as bullet points.
   */
  validationRules: string[];
}

/**
 * JSON formatting rules per locale.
 */
export const JSON_FORMATTING_RULES: Record<'de' | 'en', JsonFormattingRules> = {
  de: {
    structureInstruction: 'Halte dich strikt an folgende JSON Struktur:',
    validationRules: [
      'Nur gültiges JSON zurückgeben',
      'Keine Markdown-Codeblöcke (```)',
      'Keine HTML-Entities',
      'Keine Zeilenumbrüche innerhalb von Strings',
    ],
  },
  en: {
    structureInstruction: 'Strictly follow this JSON structure:',
    validationRules: [
      'Return only valid JSON',
      'No Markdown code blocks (```)',
      'No HTML entities',
      'No line breaks within strings',
    ],
  },
};

/**
 * Gets the JSON formatting instruction text for a locale.
 */
export const getJsonFormattingText = (locale: 'de' | 'en'): string => {
  const rules = JSON_FORMATTING_RULES[locale];
  const bulletPoints = rules.validationRules.map(rule => `- ${rule}`).join('\n');

  return `${locale === 'de' ? 'WICHTIG' : 'IMPORTANT'}:\n${bulletPoints}`;
};
