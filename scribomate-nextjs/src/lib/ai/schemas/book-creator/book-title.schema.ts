/**
 * Book Title Entity Schema
 *
 * Defines the field mappings and structure for the BookTitle entity.
 * This is the single source of truth for BookTitle field definitions.
 *
 * @module lib/ai/schemas/book-creator/book-title.schema
 */

import { EntitySchema } from '../types';

/**
 * Book Title schema definition.
 *
 * Fields:
 * - name: The book title name
 * - description: Brief description of the title
 * - coreElements: Key elements that make this title fitting
 */
export const bookTitleSchema: EntitySchema = {
  name: 'bookTitle',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 3,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Title_Name',
        en: 'title_name',
      },
      description: 'The book title',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Title_Beschreibung',
        en: 'title_description',
      },
      description: 'Brief description of why this title fits',
    },
    {
      key: 'coreElements',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'Title_Kernelemente',
        en: 'core_elements',
      },
      description: 'Key elements reflected in this title',
    },
  ],
};

export default bookTitleSchema;
