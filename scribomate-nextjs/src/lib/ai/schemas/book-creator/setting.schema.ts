/**
 * Setting Entity Schema
 *
 * Defines the field mappings and structure for the Setting entity.
 * Includes nested atmosphere object with mood and sensory details.
 *
 * @module lib/ai/schemas/book-creator/setting.schema
 */

import { EntitySchema } from '../types';

/**
 * Setting schema definition.
 *
 * Fields:
 * - name: The setting name
 * - description: Brief description of the setting
 * - location: Geographic or fictional location
 * - timePeriod: Time period or epoch
 * - atmosphere: Nested object with mood and sensory details
 */
export const settingSchema: EntitySchema = {
  name: 'setting',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Setting_Name',
        en: 'setting_name',
      },
      description: 'Name of the setting',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Setting_Beschreibung',
        en: 'setting_description',
      },
      description: 'Brief description of the setting',
    },
    {
      key: 'location',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Setting_Ort',
        en: 'setting_location',
      },
      description: 'Geographic or fictional location',
    },
    {
      key: 'timePeriod',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Setting_Zeit',
        en: 'time_period',
      },
      description: 'Time period or epoch',
    },
    {
      key: 'atmosphere',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Setting_Atmosphäre',
        en: 'atmosphere',
      },
      description: 'Atmosphere details including mood and sensory elements',
      nestedSchema: [
        {
          key: 'mood',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Stimmung',
            en: 'mood',
          },
          description: 'Basic mood of the setting',
        },
        {
          key: 'sensoryDetails',
          type: 'string[]',
          required: true,
          llmKeys: {
            de: 'Sensorische_Details',
            en: 'sensory_details',
          },
          description: 'Sensory details (sight, sound, smell, etc.)',
        },
        {
          key: 'thematicElements',
          type: 'string[]',
          required: true,
          llmKeys: {
            de: 'Thematische_Elemente',
            en: 'thematic_elements',
          },
          description: 'Thematic elements present in the setting',
        },
      ],
    },
  ],
};

export default settingSchema;
