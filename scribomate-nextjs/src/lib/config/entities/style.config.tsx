// src/lib/config/entities/style.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { Style } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Style entity configuration.
 * Defines HOW the story sounds and feels - the writing voice.
 * Uses English internal keys.
 */
export const styleConfig: EntityConfig<Style> = {
  endpoint: '/ai/style/create',
  responseKey: 'styles',
  dependencies: ['genre', 'audience', 'narrative'],

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'style.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'style.field.name.placeholder', default: 'Style name...' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'style.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'style.field.description.placeholder', default: 'Describe the writing style...' }
      }
    },
    {
      key: 'proseStyle',
      label: { i18nKey: 'style.field.proseStyle' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 3 },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'style.field.proseStyle.placeholder', default: 'Prose style...' }
      }
    },
    {
      key: 'tone',
      label: { i18nKey: 'style.field.tone' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 4, style: { variant: 'secondary', showCount: true } },
      edit: {
        editable: true,
        order: 4,
        placeholder: { i18nKey: 'style.field.tone.placeholder', default: 'Add emotional tone...' },
        style: { variant: 'secondary' }
      }
    },
    {
      key: 'sentenceStructure',
      label: { i18nKey: 'style.field.sentenceStructure' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 5 },
      edit: {
        editable: true,
        order: 5,
        placeholder: { i18nKey: 'style.field.sentenceStructure.placeholder', default: 'Sentence structure...' }
      }
    },
    {
      key: 'vocabularyLevel',
      label: { i18nKey: 'style.field.vocabularyLevel' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 6 },
      edit: {
        editable: true,
        order: 6,
        placeholder: { i18nKey: 'style.field.vocabularyLevel.placeholder', default: 'Vocabulary level...' }
      }
    },
    {
      key: 'dialogueStyle',
      label: { i18nKey: 'style.field.dialogueStyle' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 7 },
      edit: {
        editable: true,
        order: 7,
        placeholder: { i18nKey: 'style.field.dialogueStyle.placeholder', default: 'Dialogue style...' }
      }
    },
    {
      key: 'descriptionDensity',
      label: { i18nKey: 'style.field.descriptionDensity' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 8 },
      edit: {
        editable: true,
        order: 8,
        placeholder: { i18nKey: 'style.field.descriptionDensity.placeholder', default: 'Description density...' }
      }
    },
    {
      key: 'styleInfluences',
      label: { i18nKey: 'style.field.styleInfluences' },
      fieldType: 'textarea',
      step: { visible: false },
      panel: { visible: true, order: 9, isMultiline: true },
      edit: {
        editable: true,
        order: 9,
        isMultiline: true,
        placeholder: { i18nKey: 'style.field.styleInfluences.placeholder', default: 'e.g., "The sparse clarity of Hemingway meets the dark humor of Vonnegut"' }
      }
    },
    {
      key: 'avoidances',
      label: { i18nKey: 'style.field.avoidances' },
      fieldType: 'textarea',
      step: { visible: false },
      panel: { visible: true, order: 10, isMultiline: true },
      edit: {
        editable: true,
        order: 10,
        isMultiline: true,
        placeholder: { i18nKey: 'style.field.avoidances.placeholder', default: 'e.g., "Avoid purple prose, excessive adverbs, cliched metaphors"' }
      }
    },
    {
      key: 'emotionalDefaults',
      label: { i18nKey: 'style.field.emotionalDefaults', default: 'Emotional Defaults' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 11, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 11,
        objectEditor: {
          allowAddKeys: false,
          subFieldTypes: {
            defaultEmotionalRange: 'textarea',
            proseConstraints: 'textarea',
            toneGuardrails: 'textarea'
          },
          subFieldLabels: {
            defaultEmotionalRange: { i18nKey: 'style.field.emotionalDefaults.defaultEmotionalRange', default: 'Default Emotional Range' },
            proseConstraints: { i18nKey: 'style.field.emotionalDefaults.proseConstraints', default: 'Prose Constraints' },
            toneGuardrails: { i18nKey: 'style.field.emotionalDefaults.toneGuardrails', default: 'Tone Guardrails' }
          }
        }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Style',
    renderDescription: (item) => {
      const desc = item.description || 'No description';
      // Truncate to ~100 chars for card display
      const maxLen = 100;
      if (desc.length <= maxLen) return desc;
      return desc.slice(0, maxLen).trim() + '…';
    },
    renderFooter: (item) => {
      const prose = item.proseStyle;
      const tones = item.tone;
      const vocab = item.vocabularyLevel;

      const hasProse = prose && prose.trim();
      const hasTones = Array.isArray(tones) && tones.length > 0;
      const hasVocab = vocab && vocab.trim();

      if (!hasProse && !hasTones && !hasVocab) {
        return null;
      }

      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {hasProse && (
            <Tag variant="secondary" icon="✍️" size="compact">
              Prosa: {prose}
            </Tag>
          )}
          {hasTones && (
            <>
              {tones.slice(0, 3).map((tone: string, idx: number) => (
                <Tag key={`tone-${idx}`} variant="tertiary" size="compact">
                  {tone}
                </Tag>
              ))}
              {tones.length > 3 && (
                <Tag variant="tertiary" size="compact">
                  +{tones.length - 3} more
                </Tag>
              )}
            </>
          )}
          {hasVocab && (
            <Tag variant="primary" icon="📚" size="compact">
              Vokabular: {vocab}
            </Tag>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'secondary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'style.step.inputTitle' },
    inputDescription: { i18nKey: 'style.step.inputDescription' },
    selectionTitle: { i18nKey: 'style.step.selectionTitle' },
    selectionDescription: { i18nKey: 'style.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'style.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'style.step.generateButtonText' }
  },

  panel: {
    icon: 'palette',
    title: { i18nKey: 'style.panel.title', default: 'Style & Voice' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    style: { variant: 'secondary', compact: false }
  },

  compression: {
    enabled: true,
    levels: ['low', 'mid', 'high'],
    defaultLevel: 'mid'
  }
};

export default styleConfig;
