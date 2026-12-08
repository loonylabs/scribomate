/**
 * Synonym Entity Schema
 *
 * Defines the field mappings and structure for synonym suggestions.
 * Used by the text improvement feature.
 *
 * @module lib/ai/schemas/text-improvement/synonym.schema
 */

import { EntitySchema } from '../types';

/**
 * Synonym schema definition.
 *
 * The response contains an array of synonyms with nuance descriptions.
 */
export const synonymSchema: EntitySchema = {
  name: 'synonym',
  category: 'text-improvement',
  outputType: 'object',
  outputCount: 1,

  fields: [
    {
      key: 'synonyms',
      type: 'object',
      required: true,
      llmKeys: {
        de: 'synonyms',
        en: 'synonyms',
      },
      description: 'Array of synonym suggestions',
      nestedSchema: [
        {
          key: 'synonym',
          type: 'string',
          required: true,
          llmKeys: { de: 'synonym', en: 'synonym' },
          description: 'The suggested alternative word',
        },
        {
          key: 'nuance',
          type: 'string',
          required: true,
          llmKeys: { de: 'nuance', en: 'nuance' },
          description: 'Description of the word nuance',
        },
      ],
    },
    {
      key: 'originalWord',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'originalWord',
        en: 'originalWord',
      },
      description: 'The original word that was analyzed',
    },
    {
      key: 'context',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'context',
        en: 'context',
      },
      description: 'Explanation of why these synonyms fit',
    },
  ],
};

export default synonymSchema;
