/**
 * Genre Entity Schema
 *
 * Defines the field mappings and structure for the Genre entity.
 * This is the single source of truth for Genre field definitions.
 *
 * @module lib/ai/schemas/book-creator/genre.schema
 */

import { EntitySchema } from '../types';

/**
 * Genre schema definition.
 *
 * Fields:
 * - name: The genre name (e.g., "Epic Fantasy", "Urban Fantasy")
 * - description: Brief description of the genre
 * - coreElements: Key elements that define this genre
 */
export const genreSchema: EntitySchema = {
  name: 'genre',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 3,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Genre_Name',
        en: 'genre_name',
      },
      description: 'Name of the genre',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Genre_Beschreibung',
        en: 'genre_description',
      },
      description: 'Brief description of the genre',
    },
    {
      key: 'coreElements',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'Genre_Kernelemente',
        en: 'core_elements',
      },
      description: 'Key elements that define this genre',
    },
  ],
};

export default genreSchema;
