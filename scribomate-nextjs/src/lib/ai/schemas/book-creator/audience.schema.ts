/**
 * Audience Entity Schema
 *
 * Defines the field mappings and structure for the Audience entity.
 * Target audience with demographics, preferences, and interests.
 *
 * @module lib/ai/schemas/book-creator/audience.schema
 */

import { EntitySchema } from '../types';

/**
 * Audience schema definition.
 *
 * Fields:
 * - name: Target audience name
 * - description: Brief description
 * - parentGroup: Overarching group (Child, Teen, Adult, Senior, All)
 * - ageRange: Age range (e.g., 18-25)
 * - needs: What this audience needs from a book
 * - preferences: What they enjoy
 * - dislikes: What they avoid
 * - intellectLevel: Intellectual level description
 * - interests: General interests
 */
export const audienceSchema: EntitySchema = {
  name: 'audience',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Zielgruppen_Name',
        en: 'audience_name',
      },
      description: 'Name of the target audience',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Zielgruppen_Beschreibung',
        en: 'audience_description',
      },
      description: 'Brief description of the target audience',
    },
    {
      key: 'parentGroup',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Übergeordnete_Gruppe',
        en: 'parent_group',
      },
      description: 'Overarching group: Child, Teen, Adult, Senior, or All',
    },
    {
      key: 'ageRange',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Alter',
        en: 'age_range',
      },
      description: 'Age range (e.g., 18-25, 30-50)',
    },
    {
      key: 'needs',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Bedürfnisse',
        en: 'needs',
      },
      description: 'What this audience needs from a book',
    },
    {
      key: 'preferences',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Vorlieben',
        en: 'preferences',
      },
      description: 'What they enjoy reading',
    },
    {
      key: 'dislikes',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Abneigungen',
        en: 'dislikes',
      },
      description: 'What they avoid in books',
    },
    {
      key: 'intellectLevel',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Intellekt',
        en: 'intellect_level',
      },
      description: 'Intellectual level description',
    },
    {
      key: 'interests',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'Zielgruppen_Interessen',
        en: 'interests',
      },
      description: 'General interests of the audience',
    },
  ],
};

export default audienceSchema;
