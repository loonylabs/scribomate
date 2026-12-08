/**
 * Core type definitions for the Multilingual AI Schema System
 *
 * This module defines the foundational types for entity schemas,
 * field definitions, and locale-specific key mappings.
 *
 * @module lib/ai/schemas/types
 */

/**
 * Supported locales for the AI system.
 * Each locale has its own set of LLM keys and prompt templates.
 */
export type Locale = 'de' | 'en';

/**
 * Available field types for entity schemas.
 * - string: Single text value
 * - string[]: Array of strings
 * - number: Numeric value
 * - object: Nested object with its own schema
 */
export type FieldType = 'string' | 'string[]' | 'number' | 'object';

/**
 * Schema definition for a single field within an entity.
 *
 * Each field defines:
 * - Its internal key (English, camelCase)
 * - The type of data it holds
 * - Locale-specific LLM keys for prompt/response transformation
 * - Whether the field is required
 * - Optional nested schema for object types
 */
export interface FieldSchema {
  /**
   * Internal key used in TypeScript interfaces and database storage.
   * Always in English, camelCase format.
   * @example 'name', 'description', 'coreElements'
   */
  key: string;

  /**
   * The data type of this field.
   */
  type: FieldType;

  /**
   * Locale-specific keys used when communicating with the LLM.
   * German keys use German names, English keys use snake_case English.
   * @example { de: 'Genre_Name', en: 'genre_name' }
   */
  llmKeys: Record<Locale, string>;

  /**
   * Whether this field is required in the entity.
   */
  required: boolean;

  /**
   * Nested field schema for object types.
   * Only applicable when type is 'object'.
   */
  nestedSchema?: FieldSchema[];

  /**
   * Optional description for documentation purposes.
   */
  description?: string;
}

/**
 * Complete schema definition for an entity.
 *
 * The schema is the single source of truth for:
 * - Field definitions and their mappings
 * - Output format (array vs single object)
 * - Expected output count from LLM
 */
export interface EntitySchema {
  /**
   * Entity identifier used in registries and lookups.
   * @example 'genre', 'character', 'setting'
   */
  name: string;

  /**
   * All fields defined for this entity.
   */
  fields: FieldSchema[];

  /**
   * How many items the LLM should generate.
   * @example 3 for genre suggestions, 2 for character suggestions
   */
  outputCount: number;

  /**
   * Whether the LLM output is an array of items or a single object.
   */
  outputType: 'array' | 'object';

  /**
   * Optional category for organizing schemas.
   * @example 'book-creator', 'section-creator', 'whiteboard'
   */
  category?: string;
}

/**
 * Type for the schema registry - maps entity names to their schemas.
 */
export type SchemaRegistry = Record<string, EntitySchema>;

/**
 * Helper type to extract the internal type from a FieldSchema.
 * Used for generating TypeScript types from schemas.
 */
export type FieldTypeToTS<T extends FieldType> =
  T extends 'string' ? string :
  T extends 'string[]' ? string[] :
  T extends 'number' ? number :
  T extends 'object' ? Record<string, unknown> :
  never;

/**
 * Validation result for schema operations.
 */
export interface SchemaValidationResult {
  isValid: boolean;
  errors: string[];
  warnings?: string[];
}

/**
 * Configuration for transformer behavior.
 */
export interface TransformerConfig {
  /**
   * Whether to throw on missing required fields.
   * @default true
   */
  strictMode?: boolean;

  /**
   * Whether to include undefined fields in output.
   * @default false
   */
  includeUndefined?: boolean;

  /**
   * Custom default values for field types.
   */
  defaults?: Partial<Record<FieldType, unknown>>;
}

/**
 * Default transformer configuration.
 */
export const DEFAULT_TRANSFORMER_CONFIG: TransformerConfig = {
  strictMode: true,
  includeUndefined: false,
};

/**
 * All supported locales as an array for iteration.
 */
export const SUPPORTED_LOCALES: Locale[] = ['de', 'en'];

/**
 * Default locale when none is specified.
 */
export const DEFAULT_LOCALE: Locale = 'de';

/**
 * Type guard to check if a value is a valid Locale.
 */
export const isValidLocale = (value: unknown): value is Locale => {
  return typeof value === 'string' && SUPPORTED_LOCALES.includes(value as Locale);
};

/**
 * Type guard to check if a value is a valid FieldType.
 */
export const isValidFieldType = (value: unknown): value is FieldType => {
  return typeof value === 'string' && ['string', 'string[]', 'number', 'object'].includes(value);
};
