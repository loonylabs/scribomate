/**
 * Style Entity Schema
 *
 * Defines the field mappings and structure for the Style entity.
 * Style defines HOW the story sounds and feels - the writing voice.
 *
 * @module lib/ai/schemas/book-creator/style.schema
 */

import { EntitySchema } from '../types';

/**
 * Style schema definition.
 *
 * Fields:
 * - name: Style name
 * - description: Brief description of the writing style
 * - proseStyle: Overall approach to prose (literary, commercial, minimalist, etc.)
 * - tone: Emotional qualities (array)
 * - sentenceStructure: Typical sentence patterns
 * - vocabularyLevel: Word choice complexity
 * - dialogueStyle: How characters speak
 * - descriptionDensity: Amount of descriptive detail
 * - styleInfluences: Authors or works to draw inspiration from
 * - avoidances: What to avoid in the writing
 */
export const styleSchema: EntitySchema = {
  name: 'style',
  category: 'book-creator',
  outputType: 'array',
  outputCount: 2,

  fields: [
    {
      key: 'name',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Stil_Name',
        en: 'style_name',
      },
      description: 'Name of the writing style',
    },
    {
      key: 'description',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Stil_Beschreibung',
        en: 'style_description',
      },
      description: 'Brief description of the writing style',
    },
    {
      key: 'proseStyle',
      type: 'string',
      required: true,
      llmKeys: {
        de: 'Prosa_Stil',
        en: 'prose_style',
      },
      description: 'Overall approach to prose (literary, commercial, minimalist, lyrical, conversational)',
    },
    {
      key: 'tone',
      type: 'string[]',
      required: true,
      llmKeys: {
        de: 'Emotionaler_Ton',
        en: 'emotional_tone',
      },
      description: 'Dominant emotional qualities (1-3 tones)',
    },
    {
      key: 'sentenceStructure',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Satzstruktur',
        en: 'sentence_structure',
      },
      description: 'Typical sentence patterns (varied, short, long, fragmented)',
    },
    {
      key: 'vocabularyLevel',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Vokabular_Niveau',
        en: 'vocabulary_level',
      },
      description: 'Word choice complexity (simple, moderate, rich, specialized)',
    },
    {
      key: 'dialogueStyle',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Dialog_Stil',
        en: 'dialogue_style',
      },
      description: 'How characters speak (naturalistic, stylized, minimal, witty)',
    },
    {
      key: 'descriptionDensity',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Beschreibungs_Dichte',
        en: 'description_density',
      },
      description: 'Amount of descriptive detail (sparse, moderate, rich, lush)',
    },
    {
      key: 'styleInfluences',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Stil_Einflüsse',
        en: 'style_influences',
      },
      description: 'Authors or works to draw inspiration from',
    },
    {
      key: 'avoidances',
      type: 'string',
      required: false,
      llmKeys: {
        de: 'Zu_Vermeiden',
        en: 'avoidances',
      },
      description: 'What to avoid in the writing',
    },
    {
      key: 'emotionalDefaults',
      type: 'object',
      required: false,
      llmKeys: {
        de: 'Emotionale_Vorgaben',
        en: 'emotional_defaults',
      },
      description: 'Default emotional and tonal settings for the writing - can be overridden per scene',
      nestedSchema: [
        {
          key: 'defaultEmotionalRange',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Standard_Emotionale_Bandbreite',
            en: 'default_emotional_range',
          },
          description: 'The emotional spectrum the writing should typically inhabit (e.g., "nuanced and restrained", "full dramatic range", "warm with occasional melancholy")',
        },
        {
          key: 'proseConstraints',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Prosa_Einschränkungen',
            en: 'prose_constraints',
          },
          description: 'What the prose should consistently avoid (e.g., "purple prose, excessive adverbs", "clichés, on-the-nose dialogue")',
        },
        {
          key: 'toneGuardrails',
          type: 'string',
          required: true,
          llmKeys: {
            de: 'Ton_Leitplanken',
            en: 'tone_guardrails',
          },
          description: 'Emotional boundaries and consistency rules (e.g., "maintain underlying hope even in dark moments", "allow full darkness when story requires")',
        },
      ],
    },
  ],
};

export default styleSchema;
