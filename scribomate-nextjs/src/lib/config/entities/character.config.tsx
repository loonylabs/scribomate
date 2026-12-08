// src/lib/config/entities/character.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { Character } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Character entity configuration.
 * Uses English internal keys.
 */
export const characterConfig: EntityConfig<Character> = {
  endpoint: '/ai/book-creator/character',
  responseKey: 'characters',
  dependencies: ['genre', 'setting', 'audience'],  // Removed 'plot' - character now comes before plot

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'character.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'character.field.name.placeholder', default: 'Character name...' }
      }
    },
    // R39: gender + species + traits — world-global character identity.
    // Flow through `characterToEntityData()` into `cnt_entities.data` on save.
    {
      key: 'gender',
      label: { i18nKey: 'character.field.gender', default: 'Gender' },
      fieldType: 'select',
      step: { visible: false },
      panel: { visible: true, order: 2, style: { variant: 'secondary' } },
      edit: {
        editable: true,
        order: 2,
        options: ['male', 'female', 'nonbinary', 'unknown'],
        placeholder: { i18nKey: 'character.field.gender.placeholder', default: '— Select gender —' }
      }
    },
    {
      key: 'species',
      label: { i18nKey: 'character.field.species', default: 'Species' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 3, style: { variant: 'secondary' } },
      edit: {
        editable: true,
        order: 3,
        isMultiline: false,
        placeholder: { i18nKey: 'character.field.species.placeholder', default: 'e.g. human, dragon, paper plane' }
      }
    },
    {
      key: 'traits',
      label: { i18nKey: 'character.field.traits', default: 'Traits' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 4, style: { variant: 'primary', showCount: true } },
      edit: {
        editable: true,
        order: 4,
        placeholder: { i18nKey: 'character.field.traits.placeholder', default: 'Add a trait...' },
        style: { variant: 'primary' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'character.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 5, isMultiline: true },
      edit: {
        editable: true,
        order: 5,
        isMultiline: true,
        placeholder: { i18nKey: 'character.field.description.placeholder', default: 'Describe the character...' }
      }
    },
    {
      key: 'appearance',
      label: { i18nKey: 'character.field.appearance' },
      fieldType: 'textarea',
      step: { visible: false },
      panel: { visible: true, order: 6, isMultiline: true },
      edit: {
        editable: true,
        order: 6,
        isMultiline: true,
        placeholder: { i18nKey: 'character.field.appearance.placeholder', default: 'Character appearance...' }
      }
    },
    {
      key: 'strengths',
      label: { i18nKey: 'character.field.strengths' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 7, style: { variant: 'success', showCount: true } },
      edit: {
        editable: true,
        order: 7,
        placeholder: { i18nKey: 'character.field.strengths.placeholder', default: 'Add a strength...' },
        style: { variant: 'success' }
      }
    },
    {
      key: 'weaknesses',
      label: { i18nKey: 'character.field.weaknesses' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 8, style: { variant: 'warning', showCount: true } },
      edit: {
        editable: true,
        order: 8,
        placeholder: { i18nKey: 'character.field.weaknesses.placeholder', default: 'Add a weakness...' },
        style: { variant: 'warning' }
      }
    },
    {
      key: 'selfImage',
      label: { i18nKey: 'character.field.selfImage' },
      fieldType: 'textarea',
      step: { visible: false },
      panel: { visible: true, order: 9, isMultiline: true },
      edit: {
        editable: true,
        order: 9,
        isMultiline: true,
        placeholder: { i18nKey: 'character.field.selfImage.placeholder', default: 'Character self-image...' }
      }
    },
    {
      key: 'specialty',
      label: { i18nKey: 'character.field.specialty' },
      fieldType: 'textarea',
      step: { visible: false },
      panel: { visible: true, order: 10 },
      edit: {
        editable: true,
        order: 10,
        placeholder: { i18nKey: 'character.field.specialty.placeholder', default: 'Character specialty...' }
      }
    },
    {
      key: 'speakingStyle',
      label: { i18nKey: 'character.field.speakingStyle', default: 'Speaking Style' },
      fieldType: 'textarea',
      step: { visible: false },
      panel: { visible: true, order: 11, isMultiline: true },
      edit: {
        editable: true,
        order: 11,
        isMultiline: true,
        placeholder: { i18nKey: 'character.field.speakingStyle.placeholder', default: 'Character voice and catchphrases...' }
      }
    },
    {
      key: 'relationships',
      label: { i18nKey: 'character.field.relationships', default: 'Relationships' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 12, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 12,
        objectEditor: {
          allowAddKeys: false,
          subFieldTypes: {
            friends: 'textarea',
            family: 'textarea',
            rivals: 'textarea'
          },
          subFieldLabels: {
            friends: { i18nKey: 'character.field.relationships.friends', default: 'Friends' },
            family: { i18nKey: 'character.field.relationships.family', default: 'Family' },
            rivals: { i18nKey: 'character.field.relationships.rivals', default: 'Rivals' }
          }
        }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Character',
    renderDescription: (item) => item.description || 'No description',
    renderFooter: (item) => {
      const spec = item.specialty;
      const strs = item.strengths;
      const weaks = item.weaknesses;
      const self = item.selfImage;
      const voice = item.speakingStyle;

      const hasSpecialty = spec && spec.trim();
      const hasStrengths = Array.isArray(strs) && strs.length > 0;
      const hasWeaknesses = Array.isArray(weaks) && weaks.length > 0;
      const hasSelfImage = self && self.trim();
      const hasVoice = voice && voice.trim();

      if (!hasSpecialty && !hasStrengths && !hasWeaknesses && !hasSelfImage && !hasVoice) {
        return null;
      }

      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {hasSpecialty && (
            <Tag variant="tertiary" icon="🌟" size="compact">
              {spec}
            </Tag>
          )}
          {hasStrengths && (
            <>
              {strs.slice(0, 3).map((strength: string, idx: number) => (
                <Tag key={`str-${idx}`} variant="success" icon="💪" size="compact">
                  {strength}
                </Tag>
              ))}
              {strs.length > 3 && (
                <Tag variant="success" size="compact">
                  +{strs.length - 3} more
                </Tag>
              )}
            </>
          )}
          {hasWeaknesses && (
            <>
              {weaks.slice(0, 3).map((weakness: string, idx: number) => (
                <Tag key={`weak-${idx}`} variant="warning" icon="⚠️" size="compact">
                  {weakness}
                </Tag>
              ))}
              {weaks.length > 3 && (
                <Tag variant="warning" size="compact">
                  +{weaks.length - 3} more
                </Tag>
              )}
            </>
          )}
          {hasSelfImage && (
            <Tag variant="primary" icon="🪞" size="compact">
              {self}
            </Tag>
          )}
          {hasVoice && (
            <Tag variant="secondary" icon="💬" size="compact">
              {voice}
            </Tag>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'primary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'character.step.inputTitle' },
    inputDescription: { i18nKey: 'character.step.inputDescription' },
    selectionTitle: { i18nKey: 'character.step.selectionTitle' },
    selectionDescription: { i18nKey: 'character.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'character.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'character.step.generateButtonText' }
  },

  panel: {
    icon: 'user',
    title: { i18nKey: 'character.panel.title', default: 'Characters' },
    allowMultiSelection: true,
    collapsible: true,
    defaultCollapsed: false,
    requiredForPageCreation: false,
    style: { variant: 'primary', compact: false }
  },

  compression: {
    enabled: true,
    levels: ['low', 'mid', 'high'],
    defaultLevel: 'mid'
  }
};

export default characterConfig;
