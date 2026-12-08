/**
 * Schema to Type Utilities
 *
 * Provides utilities for working with EntitySchemas and TypeScript types:
 * - Type generation from schemas
 * - Runtime type checking
 * - Schema introspection utilities
 *
 * @module lib/ai/transformers/schema-to-type
 */

import {
  EntitySchema,
  FieldSchema,
  FieldType,
  Locale,
  SUPPORTED_LOCALES,
} from '../schemas/types';

// ─────────────────────────────────────────────────────────────────
// Type Mapping Utilities
// ─────────────────────────────────────────────────────────────────

/**
 * Maps FieldType to TypeScript type representation as string.
 * Useful for generating type definitions programmatically.
 */
export function fieldTypeToTypeString(type: FieldType, nestedTypeName?: string): string {
  switch (type) {
    case 'string':
      return 'string';
    case 'string[]':
      return 'string[]';
    case 'number':
      return 'number';
    case 'object':
      return nestedTypeName || 'Record<string, unknown>';
    default:
      return 'unknown';
  }
}

/**
 * Maps FieldType to a default value for that type.
 * Useful for generating default objects from schemas.
 */
export function getDefaultValue(type: FieldType): unknown {
  switch (type) {
    case 'string':
      return '';
    case 'string[]':
      return [];
    case 'number':
      return 0;
    case 'object':
      return {};
    default:
      return null;
  }
}

// ─────────────────────────────────────────────────────────────────
// Schema Introspection
// ─────────────────────────────────────────────────────────────────

/**
 * Get all required fields from a schema.
 */
export function getRequiredFields(schema: EntitySchema): FieldSchema[] {
  return schema.fields.filter(field => field.required);
}

/**
 * Get all optional fields from a schema.
 */
export function getOptionalFields(schema: EntitySchema): FieldSchema[] {
  return schema.fields.filter(field => !field.required);
}

/**
 * Get all fields that have nested schemas.
 */
export function getNestedFields(schema: EntitySchema): FieldSchema[] {
  return schema.fields.filter(field => field.type === 'object' && field.nestedSchema);
}

/**
 * Get all LLM keys for a specific locale.
 */
export function getLLMKeysForLocale(schema: EntitySchema, locale: Locale): string[] {
  return schema.fields.map(field => field.llmKeys[locale]);
}

/**
 * Get all internal keys from a schema.
 */
export function getInternalKeys(schema: EntitySchema): string[] {
  return schema.fields.map(field => field.key);
}

/**
 * Create a mapping from LLM keys to internal keys for a locale.
 */
export function createLLMToInternalKeyMap(
  schema: EntitySchema,
  locale: Locale
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const field of schema.fields) {
    map[field.llmKeys[locale]] = field.key;
  }
  return map;
}

/**
 * Create a mapping from internal keys to LLM keys for a locale.
 */
export function createInternalToLLMKeyMap(
  schema: EntitySchema,
  locale: Locale
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const field of schema.fields) {
    map[field.key] = field.llmKeys[locale];
  }
  return map;
}

// ─────────────────────────────────────────────────────────────────
// Default Object Generation
// ─────────────────────────────────────────────────────────────────

/**
 * Generate a default object from a schema with all required fields.
 * Useful for form initialization.
 */
export function generateDefaultObject(schema: EntitySchema): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const field of schema.fields) {
    if (field.required || field.type === 'object') {
      if (field.type === 'object' && field.nestedSchema) {
        result[field.key] = generateNestedDefaultObject(field.nestedSchema);
      } else {
        result[field.key] = getDefaultValue(field.type);
      }
    }
  }

  return result;
}

/**
 * Generate a default object for nested schema.
 */
function generateNestedDefaultObject(nestedSchema: FieldSchema[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const field of nestedSchema) {
    if (field.required) {
      result[field.key] = getDefaultValue(field.type);
    }
  }

  return result;
}

/**
 * Generate a complete object with all fields (required and optional).
 */
export function generateCompleteObject(schema: EntitySchema): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const field of schema.fields) {
    if (field.type === 'object' && field.nestedSchema) {
      result[field.key] = generateNestedCompleteObject(field.nestedSchema);
    } else {
      result[field.key] = getDefaultValue(field.type);
    }
  }

  return result;
}

function generateNestedCompleteObject(nestedSchema: FieldSchema[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const field of nestedSchema) {
    result[field.key] = getDefaultValue(field.type);
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────
// TypeScript Type Definition Generation
// ─────────────────────────────────────────────────────────────────

/**
 * Generate a TypeScript interface definition string from a schema.
 * Useful for code generation tools.
 *
 * @example
 * ```typescript
 * const typeDef = generateTypeDefinition(genreSchema);
 * // Returns:
 * // export interface Genre {
 * //   _id?: string;
 * //   name: string;
 * //   description: string;
 * //   coreElements: string[];
 * // }
 * ```
 */
export function generateTypeDefinition(
  schema: EntitySchema,
  options: {
    interfaceName?: string;
    includeId?: boolean;
    exportInterface?: boolean;
  } = {}
): string {
  const {
    interfaceName = capitalize(schema.name),
    includeId = true,
    exportInterface = true,
  } = options;

  const lines: string[] = [];

  // Check for nested types first
  const nestedTypes = generateNestedTypeDefinitions(schema);
  if (nestedTypes) {
    lines.push(nestedTypes);
    lines.push('');
  }

  // Interface declaration
  const exportPrefix = exportInterface ? 'export ' : '';
  lines.push(`${exportPrefix}interface ${interfaceName} {`);

  // Add _id field if requested
  if (includeId) {
    lines.push('  _id?: string;');
  }

  // Add fields
  for (const field of schema.fields) {
    const optional = field.required ? '' : '?';
    const typeName = getFieldTypeName(field, schema.name);
    lines.push(`  ${field.key}${optional}: ${typeName};`);
  }

  lines.push('}');

  return lines.join('\n');
}

/**
 * Generate nested type definitions for object fields.
 */
function generateNestedTypeDefinitions(schema: EntitySchema): string | null {
  const nestedTypes: string[] = [];

  for (const field of schema.fields) {
    if (field.type === 'object' && field.nestedSchema) {
      const nestedTypeName = `${capitalize(schema.name)}${capitalize(field.key)}`;
      const lines: string[] = [];

      lines.push(`export interface ${nestedTypeName} {`);
      for (const nestedField of field.nestedSchema) {
        const optional = nestedField.required ? '' : '?';
        const typeName = fieldTypeToTypeString(nestedField.type);
        lines.push(`  ${nestedField.key}${optional}: ${typeName};`);
      }
      lines.push('}');

      nestedTypes.push(lines.join('\n'));
    }
  }

  return nestedTypes.length > 0 ? nestedTypes.join('\n\n') : null;
}

/**
 * Get the TypeScript type name for a field.
 */
function getFieldTypeName(field: FieldSchema, parentName: string): string {
  if (field.type === 'object' && field.nestedSchema) {
    return `${capitalize(parentName)}${capitalize(field.key)}`;
  }
  return fieldTypeToTypeString(field.type);
}

// ─────────────────────────────────────────────────────────────────
// Runtime Type Checking
// ─────────────────────────────────────────────────────────────────

/**
 * Check if an object matches the expected shape of a schema.
 * Returns detailed errors for debugging.
 */
export function validateObjectAgainstSchema(
  obj: unknown,
  schema: EntitySchema
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (typeof obj !== 'object' || obj === null) {
    return { valid: false, errors: ['Expected object, got ' + typeof obj] };
  }

  const data = obj as Record<string, unknown>;

  // Check required fields
  for (const field of schema.fields) {
    if (field.required && !(field.key in data)) {
      errors.push(`Missing required field: ${field.key}`);
    }
  }

  // Validate field types
  for (const field of schema.fields) {
    if (field.key in data) {
      const value = data[field.key];
      const typeError = validateFieldValue(value, field);
      if (typeError) {
        errors.push(`${field.key}: ${typeError}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate a field value against its expected type.
 */
function validateFieldValue(value: unknown, field: FieldSchema): string | null {
  switch (field.type) {
    case 'string':
      if (typeof value !== 'string') {
        return `Expected string, got ${typeof value}`;
      }
      break;
    case 'string[]':
      if (!Array.isArray(value)) {
        return 'Expected array';
      }
      if (!value.every(v => typeof v === 'string')) {
        return 'Expected array of strings';
      }
      break;
    case 'number':
      if (typeof value !== 'number') {
        return `Expected number, got ${typeof value}`;
      }
      break;
    case 'object':
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return 'Expected object';
      }
      break;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────
// Schema Comparison Utilities
// ─────────────────────────────────────────────────────────────────

/**
 * Check if two schemas have compatible field structures.
 */
export function areSchemasCompatible(a: EntitySchema, b: EntitySchema): boolean {
  // Must have same number of required fields
  const aRequired = getRequiredFields(a);
  const bRequired = getRequiredFields(b);

  if (aRequired.length !== bRequired.length) {
    return false;
  }

  // All required field keys must match
  const aKeys = new Set(aRequired.map(f => f.key));
  const bKeys = new Set(bRequired.map(f => f.key));

  for (const key of aKeys) {
    if (!bKeys.has(key)) {
      return false;
    }
  }

  return true;
}

/**
 * Get the diff between two schemas.
 */
export function getSchemaDiff(
  a: EntitySchema,
  b: EntitySchema
): { added: string[]; removed: string[]; changed: string[] } {
  const aKeys = new Set(a.fields.map(f => f.key));
  const bKeys = new Set(b.fields.map(f => f.key));

  const added = [...bKeys].filter(k => !aKeys.has(k));
  const removed = [...aKeys].filter(k => !bKeys.has(k));

  const common = [...aKeys].filter(k => bKeys.has(k));
  const changed: string[] = [];

  for (const key of common) {
    const aField = a.fields.find(f => f.key === key)!;
    const bField = b.fields.find(f => f.key === key)!;

    if (aField.type !== bField.type || aField.required !== bField.required) {
      changed.push(key);
    }
  }

  return { added, removed, changed };
}

// ─────────────────────────────────────────────────────────────────
// LLM Key Validation
// ─────────────────────────────────────────────────────────────────

/**
 * Validate that all locales have consistent LLM keys.
 * Returns any inconsistencies found.
 */
export function validateLLMKeyConsistency(
  schema: EntitySchema
): { valid: boolean; issues: string[] } {
  const issues: string[] = [];

  for (const field of schema.fields) {
    for (const locale of SUPPORTED_LOCALES) {
      if (!field.llmKeys[locale]) {
        issues.push(`Field "${field.key}" missing LLM key for locale "${locale}"`);
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

// ─────────────────────────────────────────────────────────────────
// Utility Helpers
// ─────────────────────────────────────────────────────────────────

/**
 * Capitalize first letter of a string.
 */
function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Convert a schema name to PascalCase.
 */
export function toPascalCase(name: string): string {
  return name
    .split(/[-_\s]+/)
    .map(capitalize)
    .join('');
}

/**
 * Convert a schema name to camelCase.
 */
export function toCamelCase(name: string): string {
  const pascal = toPascalCase(name);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}
