/**
 * Character Entity Schema
 *
 * Defines the field mappings and structure for the Character entity.
 * Includes nested relationships object.
 *
 * @module lib/ai/schemas/book-creator/character.schema
 */

import { EntitySchema } from '../types';

/**
 * Character schema definition.
 *
 * Fields:
 * - name: Character name
 * - description: Brief description and role in the story
 * - appearance: Physical appearance
 * - strengths: Character strengths
 * - weaknesses: Character weaknesses
 * - selfImage: How the character sees themselves
 * - relationships: Nested object with family, friends, rivals
 * - specialty: Special ability or expertise
 * - speakingStyle: Character's unique voice and catchphrases
 */
export const characterSchema: EntitySchema = {
  name: 'character',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Character_Name',
        en: 'character_name',
      },
      description: 'Name of the character',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Character_Beschreibung',
        en: 'character_description',
      },
      description: 'Brief description and role in the story',
    },
    {
      key: 'appearance',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Character_Aussehen',
        en: 'character_appearance',
      },
      description: 'Physical appearance description',
    },
    {
      key: 'strengths',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'Character_Stärken',
        en: 'character_strengths',
      },
      description: 'Character strengths',
    },
    {
      key: 'weaknesses',
      type: 'string[]',
      required: false,
      llmKeys: {
        de: 'Character_Schwächen',
        en: 'character_weaknesses',
      },
      description: 'Character weaknesses',
    },
    {
      key: 'selfImage',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Character_Selbstbild',
        en: 'character_self_image',
      },
      description: 'How the character sees themselves',
    },
    {
      key: 'relationships',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Character_Beziehungen',
        en: 'character_relationships',
      },
      description: 'Character relationships',
      nestedSchema: [
        {
          key: 'family',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'Familie',
            en: 'family',
          },
          description: 'Family relationships',
        },
        {
          key: 'friends',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'Freunde',
            en: 'friends',
          },
          description: 'Friendships',
        },
        {
          key: 'rivals',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'Rivalen',
            en: 'rivals',
          },
          description: 'Rivalries',
        },
      ],
    },
    {
      key: 'specialty',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Character_Spezialität',
        en: 'character_specialty',
      },
      description: 'Special ability or expertise',
    },
    {
      key: 'speakingStyle',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Character_Sprechstil',
        en: 'character_speaking_style',
      },
      description: "Character's unique voice, catchphrases, and linguistic quirks",
    },
  ],
};

export default characterSchema;
