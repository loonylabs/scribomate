/**
 * Transformers Module - Entity data transformation utilities.
 *
 * This module exports the EntityTransformer class and related utilities
 * for converting between LLM and internal data formats.
 *
 * @module lib/ai/transformers
 */

export { EntityTransformer, createTransformer } from './entity-transformer';

// Schema to Type utilities
export {
  // Type mapping
  fieldTypeToTypeString,
  getDefaultValue,
  // Schema introspection
  getRequiredFields,
  getOptionalFields,
  getNestedFields,
  getLLMKeysForLocale,
  getInternalKeys,
  createLLMToInternalKeyMap,
  createInternalToLLMKeyMap,
  // Default object generation
  generateDefaultObject,
  generateCompleteObject,
  // TypeScript type generation
  generateTypeDefinition,
  // Runtime validation
  validateObjectAgainstSchema,
  // Schema comparison
  areSchemasCompatible,
  getSchemaDiff,
  // LLM key validation
  validateLLMKeyConsistency,
  // Utilities
  toPascalCase,
  toCamelCase,
} from './schema-to-type';
