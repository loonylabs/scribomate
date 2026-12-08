/**
 * WorldLore Entity Schema
 *
 * Defines the field mappings and structure for the WorldLore entity.
 * This is the single source of truth for WorldLore field definitions.
 *
 * WorldLore establishes world-level consistency data for series:
 * - premise: Core premise of the world
 * - rules: Constraints that govern the world
 * - places: Significant locations
 * - namingConventions: Patterns for naming characters and places
 *
 * @module lib/ai/schemas/book-creator/world-lore.schema
 */

import { EntitySchema } from '../types';

/**
 * WorldLore schema definition.
 *
 * Note: This outputs a single WorldLore object, not an array.
 * The rules and places are nested arrays within the object.
 */
export const worldLoreSchema: EntitySchema = {
  name: 'worldLore',
  category: 'book-creator',
  outputType: 'object',
  outputCount: 1,

  fields: [
    {
      key: 'premise',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Welt_Praemisse',
        en: 'world_premise',
      },
      description: 'Core premise of the world (high-level description)',
    },
    {
      key: 'rules',
      type: 'object',
      required: true,
      llmKeys: {
        de: 'Welt_Regeln',
        en: 'world_rules',
      },
      description: 'Rules that govern the world (array of rule objects)',
      nestedSchema: [
        {
          key: 'rule',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Regel',
            en: 'rule',
          },
          description: 'The rule text',
        },
        {
          key: 'category',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Kategorie',
            en: 'category',
          },
          description: 'Category: magic, physics, society, technology, or other',
        },
        {
          key: 'immutable',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Unveraenderlich',
            en: 'immutable',
          },
          description: 'Whether this is a core rule that cannot be changed (true/false)',
        },
      ],
    },
    {
      key: 'places',
      type: 'object',
      required: true,
      llmKeys: {
        de: 'Welt_Orte',
        en: 'world_places',
      },
      description: 'Significant places in the world (array of place objects)',
      nestedSchema: [
        {
          key: 'name',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Name',
            en: 'name',
          },
          description: 'Name of the place',
        },
        {
          key: 'description',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Beschreibung',
            en: 'description',
          },
          description: 'Description of the place',
        },
      ],
    },
    {
      key: 'namingConventions',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Namenskonventionen',
        en: 'naming_conventions',
      },
      description: 'Naming patterns for consistency',
      nestedSchema: [
        {
          key: 'characters',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'Charaktere',
            en: 'characters',
          },
          description: 'Naming patterns for characters',
        },
        {
          key: 'places',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'Orte',
            en: 'places',
          },
          description: 'Naming patterns for places',
        },
      ],
    },
  ],
};

export default worldLoreSchema;
