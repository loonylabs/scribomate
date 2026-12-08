/**
 * Beats Entity Schema
 *
 * Defines the field mappings and structure for beat suggestions.
 * A beat is a scene planning unit with nested SectionBeat structure.
 *
 * @module lib/ai/schemas/section-creator/beats.schema
 */

import { EntitySchema } from '../types';

/**
 * Beats schema definition.
 *
 * The output is a BeatSuggestion array with nested beat object.
 * Fields:
 * - description: What makes this suggestion unique
 * - beat: Nested SectionBeat object with:
 *   - goal, conflict, turn, contentBullets, transition, location, characters
 *   - scenePacing, sceneDetailLevel, sceneEmotionalTone, sceneApproach, sceneFocus, sceneProseStyle
 */
export const beatsSchema: EntitySchema = {
  name: 'beats',
  category: 'section-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'description',
        en: 'description',
      },
      description: 'What makes this suggestion unique and what focus it has',
    },
    {
      key: 'beat',
      type: 'object',
      required: true,
      llmKeys: {
        de: 'beat',
        en: 'beat',
      },
      description: 'The detailed beat structure',
      nestedSchema: [
        {
          key: 'goal',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'goal',
            en: 'goal',
          },
          description: 'Goal of this section',
        },
        {
          key: 'conflict',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'conflict',
            en: 'conflict',
          },
          description: 'Central tension or challenge',
        },
        {
          key: 'turn',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'turn',
            en: 'turn',
          },
          description: 'Turning point or development in the section',
        },
        {
          key: 'contentBullets',
          type: 'string[]',
          required: true,
          llmKeys: {
            de: 'contentBullets',
            en: 'contentBullets',
          },
          description: 'Array of concrete action bullets describing the scene',
        },
        {
          key: 'transition',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'transition',
            en: 'transition',
          },
          description: 'Transition to the next section (if not last section)',
        },
        {
          key: 'location',
          type: 'string',
          required: false,
          llmKeys: {
            de: 'location',
            en: 'location',
          },
          description: 'Scene location',
        },
        {
          key: 'characters',
          type: 'string[]',
          required: false,
          llmKeys: {
            de: 'characters',
            en: 'characters',
          },
          description: 'Characters involved in this scene',
        },
        {
          key: 'scenePacing',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'scenePacing',
            en: 'scenePacing',
          },
          description: 'Pacing for this specific scene (e.g., "rapid and breathless", "slow and contemplative", "building tension")',
        },
        {
          key: 'sceneDetailLevel',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'sceneDetailLevel',
            en: 'sceneDetailLevel',
          },
          description: 'Detail level for this scene (e.g., "rich sensory immersion", "sparse and essential", "focused on dialogue")',
        },
        {
          key: 'sceneEmotionalTone',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'sceneEmotionalTone',
            en: 'sceneEmotionalTone',
          },
          description: 'Emotional tone for this scene (e.g., "tense with mounting dread", "warm and nostalgic", "bittersweet")',
        },
        {
          key: 'sceneApproach',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'sceneApproach',
            en: 'sceneApproach',
          },
          description: 'Writing approach for this scene (e.g., "full immersive scene", "quick transitional summary", "deep internal monologue")',
        },
        {
          key: 'sceneFocus',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'sceneFocus',
            en: 'sceneFocus',
          },
          description: 'Primary focus of this scene (e.g., "dialogue-driven character reveal", "action sequence", "atmospheric worldbuilding")',
        },
        {
          key: 'sceneProseStyle',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'sceneProseStyle',
            en: 'sceneProseStyle',
          },
          description: 'Prose style for this scene - sentence structure, vocabulary level, and language rhythm that may deviate from global style',
        },
      ],
    },
  ],
};

export default beatsSchema;
