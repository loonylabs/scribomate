/**
 * Narrative Entity Schema
 *
 * Defines the field mappings and structure for the Narrative entity.
 * Most complex schema with two nested objects: impact and styleElements.
 *
 * @module lib/ai/schemas/book-creator/narrative.schema
 */

import { EntitySchema } from '../types';

/**
 * Narrative schema definition.
 *
 * Fields:
 * - name: Narrative structure name
 * - description: Brief description
 * - narrativeTechnique: Primary narrative technique
 * - temporalStructure: Time structure description
 * - perspective: Narrative perspective
 * - impact: Nested object with reader experience and strengths/challenges
 * - styleElements: Nested object with dialogue, style, complexity, rhythm
 */
export const narrativeSchema: EntitySchema = {
  name: 'narrative',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Narrativ_Name',
        en: 'narrative_name',
      },
      description: 'Name of the narrative structure',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Narrativ_Beschreibung',
        en: 'narrative_description',
      },
      description: 'Brief description of the narrative structure',
    },
    {
      key: 'narrativeTechnique',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Narrativ_Erzähltechnik',
        en: 'narrative_technique',
      },
      description: 'Primary narrative technique',
    },
    {
      key: 'temporalStructure',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Narrativ_Zeitliche_Struktur',
        en: 'temporal_structure',
      },
      description: 'Time structure description',
    },
    {
      key: 'perspective',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Narrativ_Perspektive',
        en: 'perspective',
      },
      description: 'Narrative perspective',
    },
    {
      key: 'impact',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Narrativ_Wirkung',
        en: 'impact',
      },
      description: 'Narrative impact on reader',
      nestedSchema: [
        {
          key: 'readerExperience',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Lesererfahrung',
            en: 'reader_experience',
          },
          description: 'Effect on the reader',
        },
        {
          key: 'narrativeStrengths',
          type: 'string[]',
          required: true,
          llmKeys: {
            de: 'Narrative_Stärken',
            en: 'narrative_strengths',
          },
          description: 'Strengths of this narrative approach',
        },
        {
          key: 'challenges',
          type: 'string[]',
          required: true,
          llmKeys: {
            de: 'Herausforderungen',
            en: 'challenges',
          },
          description: 'Challenges when using this approach',
        },
      ],
    },
    {
      key: 'styleElements',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Narrativ_Stilistische_Elemente',
        en: 'style_elements',
      },
      description: 'Stylistic elements of the narrative',
      nestedSchema: [
        {
          key: 'dialoguePortion',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Dialog_Anteil',
            en: 'dialogue_portion',
          },
          description: 'Preferred portion of dialogue (High, Medium, Low)',
        },
        {
          key: 'dialogueStyle',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Dialog_Stil',
            en: 'dialogue_style',
          },
          description: 'Style of dialogues',
        },
        {
          key: 'linguisticStyle',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Sprachlicher_Stil',
            en: 'linguistic_style',
          },
          description: 'Preferred linguistic style',
        },
        {
          key: 'sentenceComplexity',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Satzkomplexität',
            en: 'sentence_complexity',
          },
          description: 'Complexity of sentences',
        },
        {
          key: 'rhythm',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Rhythmus',
            en: 'rhythm',
          },
          description: 'Rhythm of the text',
        },
      ],
    },
    {
      key: 'writingDefaults',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Narrativ_Schreib_Vorgaben',
        en: 'writing_defaults',
      },
      description: 'Default writing approach for scenes - can be overridden per scene',
      nestedSchema: [
        {
          key: 'defaultSceneApproach',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Standard_Szenen_Ansatz',
            en: 'default_scene_approach',
          },
          description: 'How scenes should be written by default (e.g., "fully immersive scenic", "balanced show and tell", "economical with selective deep dives")',
        },
        {
          key: 'defaultPacing',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Standard_Tempo',
            en: 'default_pacing',
          },
          description: 'Base pacing tendency for the narrative (e.g., "measured and deliberate", "brisk and engaging", "varied based on emotional beats")',
        },
        {
          key: 'defaultDetailLevel',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Standard_Detailtiefe',
            en: 'default_detail_level',
          },
          description: 'Default level of scene detail (e.g., "rich and immersive", "moderate and balanced", "sparse and essential")',
        },
      ],
    },
  ],
};

export default narrativeSchema;
