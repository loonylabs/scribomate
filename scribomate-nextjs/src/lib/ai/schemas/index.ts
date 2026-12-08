/**
 * Schema Registry - Central registry for all entity schemas.
 *
 * This module exports all entity schemas and provides a registry
 * for dynamic lookup by entity name.
 *
 * @module lib/ai/schemas
 */

import { EntitySchema, SchemaRegistry } from './types';

// Re-export types
export * from './types';

// Import schemas
// Book Creator schemas
import { genreSchema } from './book-creator/genre.schema';
import { characterSchema } from './book-creator/character.schema';
import { settingSchema } from './book-creator/setting.schema';
import { audienceSchema } from './book-creator/audience.schema';
import { plotSchema } from './book-creator/plot.schema';
import { narrativeSchema } from './book-creator/narrative.schema';
import { styleSchema } from './book-creator/style.schema';
import { sectionSchema } from './book-creator/section.schema';
import { bookTitleSchema } from './book-creator/book-title.schema';
import { worldLoreSchema } from './book-creator/world-lore.schema';

// Section Creator schemas
import { beatsSchema } from './section-creator/beats.schema';
import { draftsSchema } from './section-creator/drafts.schema';
import { critiqueSchema } from './section-creator/critique.schema';
import { rewriteSchema } from './section-creator/rewrite.schema';
import { summarySchema } from './section-creator/summary.schema';

// Series Manager schemas
import { seriesIdeasSchema } from './series-manager/series-ideas.schema';
import { seriesPlotSchema } from './series-manager/series-plot.schema';

// Text Improvement schemas
import { synonymSchema } from './text-improvement/synonym.schema';

// Re-export individual schemas for direct import
export { genreSchema } from './book-creator/genre.schema';
export { characterSchema } from './book-creator/character.schema';
export { settingSchema } from './book-creator/setting.schema';
export { audienceSchema } from './book-creator/audience.schema';
export { plotSchema } from './book-creator/plot.schema';
export { narrativeSchema } from './book-creator/narrative.schema';
export { styleSchema } from './book-creator/style.schema';
export { sectionSchema } from './book-creator/section.schema';
export { bookTitleSchema } from './book-creator/book-title.schema';
export { worldLoreSchema } from './book-creator/world-lore.schema';

// Section Creator schemas
export { beatsSchema } from './section-creator/beats.schema';
export { draftsSchema } from './section-creator/drafts.schema';
export { critiqueSchema } from './section-creator/critique.schema';
export { rewriteSchema } from './section-creator/rewrite.schema';
export { summarySchema } from './section-creator/summary.schema';

// Series Manager schemas
export { seriesIdeasSchema } from './series-manager/series-ideas.schema';
export { seriesPlotSchema } from './series-manager/series-plot.schema';

// Text Improvement schemas
export { synonymSchema } from './text-improvement/synonym.schema';

/**
 * Registry of all entity schemas.
 * Maps entity names to their schema definitions.
 */
export const schemasRegistry: SchemaRegistry = {
  // Book Creator entities
  genre: genreSchema,
  character: characterSchema,
  setting: settingSchema,
  audience: audienceSchema,
  plot: plotSchema,
  narrative: narrativeSchema,
  style: styleSchema,
  section: sectionSchema,
  bookTitle: bookTitleSchema,
  worldLore: worldLoreSchema,

  // Section Creator entities
  beats: beatsSchema,
  drafts: draftsSchema,
  critique: critiqueSchema,
  rewrite: rewriteSchema,
  summary: summarySchema,

  // Series Manager entities
  'series-ideas': seriesIdeasSchema,
  'series-plot': seriesPlotSchema,

  // Text Improvement entities
  synonym: synonymSchema,
};

/**
 * Get a schema by entity name.
 *
 * @param entityName - The name of the entity
 * @returns The schema or undefined if not found
 */
export function getSchema(entityName: string): EntitySchema | undefined {
  return schemasRegistry[entityName];
}

/**
 * Check if a schema exists for an entity.
 *
 * @param entityName - The name of the entity
 * @returns True if schema exists
 */
export function hasSchema(entityName: string): boolean {
  return entityName in schemasRegistry;
}

/**
 * Get all registered entity names.
 *
 * @returns Array of entity names
 */
export function getRegisteredEntities(): string[] {
  return Object.keys(schemasRegistry);
}

/**
 * Get all schemas for a category.
 *
 * @param category - The category to filter by
 * @returns Array of schemas in the category
 */
export function getSchemasByCategory(category: string): EntitySchema[] {
  return Object.values(schemasRegistry).filter(
    schema => schema.category === category
  );
}

/**
 * Register a schema dynamically.
 * Used for testing or runtime registration.
 *
 * @param schema - The schema to register
 */
export function registerSchema(schema: EntitySchema): void {
  schemasRegistry[schema.name] = schema;
}

/**
 * Unregister a schema.
 * Primarily used for testing.
 *
 * @param entityName - The entity name to unregister
 */
export function unregisterSchema(entityName: string): void {
  delete schemasRegistry[entityName];
}
