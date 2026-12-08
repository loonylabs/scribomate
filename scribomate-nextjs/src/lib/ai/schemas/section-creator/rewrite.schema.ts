/**
 * Rewrite Entity Schema
 *
 * Defines the field mappings and structure for rewritten drafts.
 * A rewrite is an improved version of a section draft.
 *
 * @module lib/ai/schemas/section-creator/rewrite.schema
 */

import { EntitySchema } from '../types';

/**
 * Rewrite schema definition.
 *
 * The output is a single improved SectionDraft.
 */
export const rewriteSchema: EntitySchema = {
  name: 'rewrite',
  category: 'section-creator',
  outputType: 'object',
  outputCount: 1,

  fields: [
    {
      key: 'title',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'title',
        en: 'title',
      },
      description: 'Title for the rewritten draft',
    },
    {
      key: 'content',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'content',
        en: 'content',
      },
      description: 'The improved section text',
    },
    {
      key: 'approach',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'approach',
        en: 'approach',
      },
      description: 'The improvement approach used',
    },
    {
      key: 'modifiedSentences',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'modifiedSentences',
        en: 'modifiedSentences',
      },
      description: 'List of sentences that were modified',
    },
  ],
};

export default rewriteSchema;
