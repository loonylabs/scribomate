/**
 * Critique Entity Schema
 *
 * Defines the field mappings and structure for critique results.
 * A critique analyzes a draft across multiple quality categories.
 *
 * @module lib/ai/schemas/section-creator/critique.schema
 */

import { EntitySchema } from '../types';

/**
 * Critique schema definition.
 *
 * The output is a CritiqueCategoryResult array.
 * Each category represents one aspect of the critique.
 */
export const critiqueSchema: EntitySchema = {
  name: 'critique',
  category: 'section-creator',
  outputType: 'array',
  outputCount: 5, // 5 categories: wordVariety, sentenceStructure, logicFlow, transitions, characterConsistency

  fields: [
    {
      key: 'category',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'category',
        en: 'category',
      },
      description: 'Category ID: wordVariety, sentenceStructure, logicFlow, transitions, or characterConsistency',
    },
    {
      key: 'categoryLabel',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'categoryLabel',
        en: 'categoryLabel',
      },
      description: 'Human-readable category label',
    },
    {
      key: 'score',
      type: 'number',
      required: true,
      llmKeys: {
        de: 'score',
        en: 'score',
      },
      description: 'Score from 1-10 for this category',
    },
    {
      key: 'issues',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'issues',
        en: 'issues',
      },
      description: 'List of identified issues in this category',
    },
    {
      key: 'examples',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'examples',
        en: 'examples',
      },
      description: 'Specific examples from the text',
    },
    {
      key: 'explanation',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'explanation',
        en: 'explanation',
      },
      description: 'Detailed explanation of the analysis',
    },
    {
      key: 'suggestions',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'suggestions',
        en: 'suggestions',
      },
      description: 'Improvement suggestions for this category',
    },
  ],
};

export default critiqueSchema;
