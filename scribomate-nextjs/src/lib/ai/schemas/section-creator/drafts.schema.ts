/**
 * Drafts Entity Schema
 *
 * Defines the field mappings and structure for section drafts.
 * A draft is a written section text with metadata.
 *
 * @module lib/ai/schemas/section-creator/drafts.schema
 */

import { EntitySchema } from '../types';

/**
 * Drafts schema definition.
 *
 * The output is a SectionDraft array.
 * Fields:
 * - title: Draft title
 * - content: The actual written text
 * - approach: Writing approach used
 */
export const draftsSchema: EntitySchema = {
  name: 'drafts',
  category: 'section-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'title',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'title',
        en: 'title',
      },
      description: 'Title for this draft',
    },
    {
      key: 'content',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'content',
        en: 'content',
      },
      description: 'The written section text',
    },
    {
      key: 'approach',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'approach',
        en: 'approach',
      },
      description: 'Writing approach or style used for this draft',
    },
  ],
};

export default draftsSchema;
