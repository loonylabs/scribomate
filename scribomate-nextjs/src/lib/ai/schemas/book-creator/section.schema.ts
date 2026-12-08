/**
 * Section Entity Schema
 *
 * Defines the field mappings and structure for the Section entity.
 * A Section represents a scene - a continuous narrative moment.
 *
 * @module lib/ai/schemas/book-creator/section.schema
 */

import { EntitySchema } from '../types';

/**
 * Section schema definition.
 *
 * Fields:
 * - name: The section/scene name
 * - description: Brief description of what happens in this scene
 */
export const sectionSchema: EntitySchema = {
  name: 'section',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 6, // Variable based on story complexity (3-12)

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Section_Name',
        en: 'section_name',
      },
      description: 'Name of the section/scene',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Section_Beschreibung',
        en: 'section_description',
      },
      description: 'Brief description of what happens in this scene',
    },
  ],
};

export default sectionSchema;
