/**
 * Series Plot Entity Schema
 *
 * Defines the field mappings for AI-generated series main plot/theme.
 *
 * @module lib/ai/schemas/series-manager/series-plot.schema
 */

import { EntitySchema } from '../types';

/**
 * Series plot schema definition.
 *
 * Fields:
 * - mainPlot: The overarching plot of the series
 * - mainTheme: The central theme
 * - overarchingConflict: The main conflict spanning the series
 * - suggestedEpisodeCount: Suggested number of episodes
 */
export const seriesPlotSchema: EntitySchema = {
  name: 'series-plot',
  category: 'series-manager',
  outputType: 'object',
  outputCount: 1,

  fields: [
    {
      key: 'mainPlot',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Haupthandlung',
        en: 'main_plot',
      },
      description: 'The overarching plot of the series',
    },
    {
      key: 'mainTheme',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Hauptthema',
        en: 'main_theme',
      },
      description: 'The central theme of the series',
    },
    {
      key: 'overarchingConflict',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Übergreifender_Konflikt',
        en: 'overarching_conflict',
      },
      description: 'The main conflict spanning the series',
    },
    {
      key: 'suggestedEpisodeCount',
      type: 'number',
      required: false,
      llmKeys: {
        de: 'Vorgeschlagene_Episodenanzahl',
        en: 'suggested_episode_count',
      },
      description: 'Suggested number of episodes',
    },
  ],
};

export default seriesPlotSchema;
