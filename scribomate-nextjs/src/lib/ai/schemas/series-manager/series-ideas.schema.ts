/**
 * Series Ideas Entity Schema
 *
 * Defines the field mappings and structure for AI-generated episode ideas.
 *
 * @module lib/ai/schemas/series-manager/series-ideas.schema
 */

import { EntitySchema } from '../types';

/**
 * Series ideas schema definition.
 *
 * Fields:
 * - title: Episode title
 * - description: Brief episode description
 * - plotHook: The hook/conflict for this episode
 * - suggestedOrder: Suggested order in the series
 */
export const seriesIdeasSchema: EntitySchema = {
  name: 'series-ideas',
  category: 'series-manager',
  outputType: 'array',
  outputCount: 3,

  fields: [
    {
      key: 'title',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Episoden_Titel',
        en: 'episode_title',
      },
      description: 'Title of the episode idea',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Episoden_Beschreibung',
        en: 'episode_description',
      },
      description: 'Brief description of the episode',
    },
    {
      key: 'plotHook',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Handlungshaken',
        en: 'plot_hook',
      },
      description: 'The hook or central conflict for this episode',
    },
    {
      key: 'suggestedOrder',
      type: 'number',
      required: false,
      llmKeys: {
        de: 'Vorgeschlagene_Reihenfolge',
        en: 'suggested_order',
      },
      description: 'Suggested order in the series',
    },
  ],
};

export default seriesIdeasSchema;
