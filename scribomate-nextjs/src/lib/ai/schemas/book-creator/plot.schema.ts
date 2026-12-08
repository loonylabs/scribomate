/**
 * Plot Entity Schema
 *
 * Defines the field mappings and structure for the Plot entity.
 *
 * @module lib/ai/schemas/book-creator/plot.schema
 */

import { EntitySchema } from '../types';

/**
 * Plot schema definition.
 *
 * Fields:
 * - name: The plot structure name (e.g., "Hero's Journey", "Three-Act Structure")
 * - description: Brief description of the plot structure
 * - keyMoments: Key moments/turning points in the story
 */
export const plotSchema: EntitySchema = {
  name: 'plot',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Plot_Name',
        en: 'plot_name',
      },
      description: 'Name of the plot structure',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Plot_Beschreibung',
        en: 'plot_description',
      },
      description: 'Brief description of the plot structure',
    },
    {
      key: 'keyMoments',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'Plot_Schlüsselmomente',
        en: 'key_moments',
      },
      description: 'Key moments and turning points in the story',
    },
  ],
};

export default plotSchema;
