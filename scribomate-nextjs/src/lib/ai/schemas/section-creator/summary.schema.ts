/**
 * Summary Entity Schema
 *
 * Defines the field mappings and structure for section summaries.
 * A summary captures key elements of a completed section for continuity.
 *
 * @module lib/ai/schemas/section-creator/summary.schema
 */

import { EntitySchema } from '../types';

/**
 * Summary schema definition.
 *
 * The output is a single SectionSummary object.
 */
export const summarySchema: EntitySchema = {
  name: 'summary',
  category: 'section-creator',
  outputType: 'object',
  outputCount: 1,

  fields: [
    {
      key: 'pageTitle',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'pageTitle',
        en: 'pageTitle',
      },
      description: 'Title of the section/page',
    },
    {
      key: 'characters',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'characters',
        en: 'characters',
      },
      description: 'Characters appearing in this section',
    },
    {
      key: 'locations',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'locations',
        en: 'locations',
      },
      description: 'Locations featured in this section',
    },
    {
      key: 'timeframe',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'timeframe',
        en: 'timeframe',
      },
      description: 'Timeframe of the section',
    },
    {
      key: 'plotProgression',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'plotProgression',
        en: 'plotProgression',
      },
      description: 'How the plot advanced in this section',
    },
    {
      key: 'newInformation',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'newInformation',
        en: 'newInformation',
      },
      description: 'New information revealed in this section',
    },
    {
      key: 'importantDetails',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'importantDetails',
        en: 'importantDetails',
      },
      description: 'Important details to remember',
    },
    {
      key: 'continuityNotes',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'continuityNotes',
        en: 'continuityNotes',
      },
      description: 'Notes for maintaining continuity',
    },
    {
      key: 'mood',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'mood',
        en: 'mood',
      },
      description: 'Overall mood or atmosphere',
    },
    {
      key: 'specificDetails',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'specificDetails',
        en: 'specificDetails',
      },
      description: 'Specific details worth tracking',
    },
    {
      key: 'openQuestions',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'openQuestions',
        en: 'openQuestions',
      },
      description: 'Questions left open for future sections',
    },
    {
      key: 'endState',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'endState',
        en: 'endState',
      },
      description: 'State of affairs at section end',
    },
  ],
};

export default summarySchema;
