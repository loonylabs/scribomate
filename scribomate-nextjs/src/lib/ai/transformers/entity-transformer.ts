/**
 * Entity Transformer for bidirectional key transformation.
 *
 * Transforms data between:
 * - LLM format (locale-specific keys like Genre_Name, genre_name)
 * - Internal format (English camelCase keys like name, description)
 *
 * @module lib/ai/transformers/entity-transformer
 */

import {
  EntitySchema,
  FieldSchema,
  Locale,
  TransformerConfig,
  DEFAULT_TRANSFORMER_CONFIG,
} from '../schemas/types';

/**
 * Transformer for converting between LLM and internal data formats.
 *
 * @template T - The internal TypeScript type for the entity
 *
 * @example
 * ```typescript
 * const transformer = new EntityTransformer<Genre[]>(genreSchema);
 *
 * // LLM response → Internal format
 * const genres = transformer.fromLLM(llmResponse, 'de');
 *
 * // Internal format → LLM format (for context injection)
 * const llmFormat = transformer.toLLM(genres, 'de');
 *
 * // Generate JSON schema for prompts
 * const schema = transformer.generateJsonSchema('de');
 * ```
 */
export class EntityTransformer<T> {
  private readonly schema: EntitySchema;
  private readonly config: TransformerConfig;

  /**
   * Creates a new EntityTransformer instance.
   *
   * @param schema - The entity schema defining field mappings
   * @param config - Optional transformer configuration
   */
  constructor(schema: EntitySchema, config: Partial<TransformerConfig> = {}) {
    this.schema = schema;
    this.config = { ...DEFAULT_TRANSFORMER_CONFIG, ...config };
  }

  /**
   * Transform LLM response (locale keys) → Internal format (English keys).
   *
   * @param data - Raw data from LLM response
   * @param locale - The locale used for the LLM request
   * @returns Transformed data with internal English keys
   */
  fromLLM(data: unknown, locale: Locale): T {
    if (this.schema.outputType === 'array' && Array.isArray(data)) {
      return data.map(item => this.transformObjectFromLLM(item, locale)) as T;
    }
    return this.transformObjectFromLLM(data, locale) as T;
  }

  /**
   * Transform Internal format (English keys) → LLM format (locale keys).
   * Used when injecting existing context into prompts.
   *
   * @param data - Internal data with English keys
   * @param locale - The target locale for LLM communication
   * @returns Data with locale-specific LLM keys
   */
  toLLM(data: T, locale: Locale): unknown {
    if (this.schema.outputType === 'array' && Array.isArray(data)) {
      return data.map(item => this.transformObjectToLLM(item, locale));
    }
    return this.transformObjectToLLM(data as object, locale);
  }

  /**
   * Generate JSON schema string for prompt injection.
   * Creates an example object showing the expected structure.
   *
   * @param locale - The locale for the schema keys
   * @returns JSON string with example structure
   */
  generateJsonSchema(locale: Locale): string {
    const example = this.generateExampleObject(locale);

    if (this.schema.outputType === 'array') {
      return JSON.stringify([example], null, 2);
    }
    return JSON.stringify(example, null, 2);
  }

  /**
   * Get the schema used by this transformer.
   */
  getSchema(): EntitySchema {
    return this.schema;
  }

  /**
   * Validate that data matches the expected schema structure.
   *
   * @param data - Data to validate
   * @param locale - Locale to use for key validation
   * @returns Validation result with errors if any
   */
  validate(data: unknown, locale: Locale): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (this.schema.outputType === 'array') {
      if (!Array.isArray(data)) {
        errors.push('Expected array but received ' + typeof data);
        return { isValid: false, errors };
      }

      data.forEach((item, index) => {
        const itemErrors = this.validateObject(item, locale);
        itemErrors.forEach(err => errors.push(`[${index}] ${err}`));
      });
    } else {
      if (typeof data !== 'object' || data === null || Array.isArray(data)) {
        errors.push('Expected object but received ' + typeof data);
        return { isValid: false, errors };
      }
      errors.push(...this.validateObject(data, locale));
    }

    return { isValid: errors.length === 0, errors };
  }

  // ─────────────────────────────────────────────────────────────────
  // Private: Transform FROM LLM
  // ─────────────────────────────────────────────────────────────────

  private transformObjectFromLLM(obj: unknown, locale: Locale): Record<string, unknown> {
    if (typeof obj !== 'object' || obj === null) {
      return {};
    }

    const result: Record<string, unknown> = {};
    const sourceObj = obj as Record<string, unknown>;

    for (const field of this.schema.fields) {
      const llmKey = field.llmKeys[locale];
      const value = sourceObj[llmKey];

      if (value !== undefined) {
        if (field.type === 'object' && field.nestedSchema) {
          result[field.key] = this.transformNestedObjectFromLLM(value, field.nestedSchema, locale);
        } else {
          result[field.key] = value;
        }
      } else if (this.config.includeUndefined) {
        result[field.key] = undefined;
      }
    }

    // Preserve _id if present
    if ('_id' in sourceObj) {
      result._id = sourceObj._id;
    }

    return result;
  }

  private transformNestedObjectFromLLM(
    obj: unknown,
    nestedSchema: FieldSchema[],
    locale: Locale
  ): Record<string, unknown> {
    if (typeof obj !== 'object' || obj === null) {
      return {};
    }

    const result: Record<string, unknown> = {};
    const sourceObj = obj as Record<string, unknown>;

    for (const field of nestedSchema) {
      const llmKey = field.llmKeys[locale];
      const value = sourceObj[llmKey];

      if (value !== undefined) {
        if (field.type === 'object' && field.nestedSchema) {
          result[field.key] = this.transformNestedObjectFromLLM(value, field.nestedSchema, locale);
        } else {
          result[field.key] = value;
        }
      }
    }

    return result;
  }

  // ─────────────────────────────────────────────────────────────────
  // Private: Transform TO LLM
  // ─────────────────────────────────────────────────────────────────

  private transformObjectToLLM(obj: object, locale: Locale): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    const sourceObj = obj as Record<string, unknown>;

    for (const field of this.schema.fields) {
      const llmKey = field.llmKeys[locale];
      const value = sourceObj[field.key];

      if (value !== undefined) {
        if (field.type === 'object' && field.nestedSchema) {
          result[llmKey] = this.transformNestedObjectToLLM(value as object, field.nestedSchema, locale);
        } else {
          result[llmKey] = value;
        }
      }
    }

    return result;
  }

  private transformNestedObjectToLLM(
    obj: object,
    nestedSchema: FieldSchema[],
    locale: Locale
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    const sourceObj = obj as Record<string, unknown>;

    for (const field of nestedSchema) {
      const llmKey = field.llmKeys[locale];
      const value = sourceObj[field.key];

      if (value !== undefined) {
        if (field.type === 'object' && field.nestedSchema) {
          result[llmKey] = this.transformNestedObjectToLLM(value as object, field.nestedSchema, locale);
        } else {
          result[llmKey] = value;
        }
      }
    }

    return result;
  }

  // ─────────────────────────────────────────────────────────────────
  // Private: Generate Example Object
  // ─────────────────────────────────────────────────────────────────

  private generateExampleObject(locale: Locale): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    for (const field of this.schema.fields) {
      const llmKey = field.llmKeys[locale];
      result[llmKey] = this.generateExampleValue(field, locale);
    }

    return result;
  }

  private generateExampleValue(field: FieldSchema, locale: Locale): unknown {
    switch (field.type) {
      case 'string':
        return '...';
      case 'string[]':
        return ['...', '...'];
      case 'number':
        return 0;
      case 'object':
        if (field.nestedSchema) {
          return this.generateNestedExample(field.nestedSchema, locale);
        }
        return {};
      default:
        return '...';
    }
  }

  private generateNestedExample(
    nestedSchema: FieldSchema[],
    locale: Locale
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    for (const field of nestedSchema) {
      const llmKey = field.llmKeys[locale];
      result[llmKey] = this.generateExampleValue(field, locale);
    }

    return result;
  }

  // ─────────────────────────────────────────────────────────────────
  // Private: Validation
  // ─────────────────────────────────────────────────────────────────

  private validateObject(obj: unknown, locale: Locale): string[] {
    const errors: string[] = [];

    if (typeof obj !== 'object' || obj === null) {
      return ['Expected object but received ' + typeof obj];
    }

    const sourceObj = obj as Record<string, unknown>;

    for (const field of this.schema.fields) {
      const llmKey = field.llmKeys[locale];
      const value = sourceObj[llmKey];

      if (field.required && value === undefined) {
        errors.push(`Missing required field: ${llmKey}`);
        continue;
      }

      if (value !== undefined) {
        const typeError = this.validateFieldType(value, field, locale);
        if (typeError) {
          errors.push(`${llmKey}: ${typeError}`);
        }
      }
    }

    return errors;
  }

  private validateFieldType(value: unknown, field: FieldSchema, locale: Locale): string | null {
    switch (field.type) {
      case 'string':
        if (typeof value !== 'string') {
          return `Expected string but got ${typeof value}`;
        }
        break;
      case 'string[]':
        if (!Array.isArray(value) || !value.every(v => typeof v === 'string')) {
          return 'Expected array of strings';
        }
        break;
      case 'number':
        if (typeof value !== 'number') {
          return `Expected number but got ${typeof value}`;
        }
        break;
      case 'object':
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          return 'Expected object';
        }
        if (field.nestedSchema) {
          const nestedErrors = this.validateNestedObject(value, field.nestedSchema, locale);
          if (nestedErrors.length > 0) {
            return nestedErrors.join(', ');
          }
        }
        break;
    }
    return null;
  }

  private validateNestedObject(obj: unknown, nestedSchema: FieldSchema[], locale: Locale): string[] {
    const errors: string[] = [];
    const sourceObj = obj as Record<string, unknown>;

    for (const field of nestedSchema) {
      const llmKey = field.llmKeys[locale];
      const value = sourceObj[llmKey];

      if (field.required && value === undefined) {
        errors.push(`Missing ${llmKey}`);
      }
    }

    return errors;
  }
}

/**
 * Factory function to create a transformer for an entity.
 */
export function createTransformer<T>(
  schema: EntitySchema,
  config?: Partial<TransformerConfig>
): EntityTransformer<T> {
  return new EntityTransformer<T>(schema, config);
}
