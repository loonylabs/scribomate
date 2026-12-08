// src/lib/config/entities/audience.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { Audience } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Audience entity configuration.
 * Uses English internal keys.
 */
export const audienceConfig: EntityConfig<Audience> = {
  endpoint: '/ai/book-creator/audience',
  responseKey: 'audiences',
  dependencies: ['genre'],

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'audience.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'audience.field.name.placeholder', default: 'Target audience name...' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'audience.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'audience.field.description.placeholder', default: 'Describe the target audience...' }
      }
    },
    {
      key: 'ageRange',
      label: { i18nKey: 'audience.field.age' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 3 },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'audience.field.age.placeholder', default: 'Age range...' }
      }
    },
    {
      key: 'needs',
      label: { i18nKey: 'audience.field.needs' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 4, style: { variant: 'tertiary', showCount: true } },
      edit: {
        editable: true,
        order: 4,
        placeholder: { i18nKey: 'audience.field.needs.placeholder', default: 'Add a need...' },
        style: { variant: 'tertiary' }
      }
    },
    {
      key: 'preferences',
      label: { i18nKey: 'audience.field.preferences' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 5, style: { variant: 'success', showCount: true } },
      edit: {
        editable: true,
        order: 5,
        placeholder: { i18nKey: 'audience.field.preferences.placeholder', default: 'Add a preference...' },
        style: { variant: 'success' }
      }
    },
    {
      key: 'dislikes',
      label: { i18nKey: 'audience.field.dislikes' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 6, style: { variant: 'warning', showCount: true } },
      edit: {
        editable: true,
        order: 6,
        placeholder: { i18nKey: 'audience.field.dislikes.placeholder', default: 'Add a dislike...' },
        style: { variant: 'warning' }
      }
    },
    {
      key: 'interests',
      label: { i18nKey: 'audience.field.interests' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 7, style: { variant: 'tertiary', showCount: true } },
      edit: {
        editable: true,
        order: 7,
        placeholder: { i18nKey: 'audience.field.interests.placeholder', default: 'Add an interest...' },
        style: { variant: 'tertiary' }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Audience',
    renderDescription: (item) => item.description || 'No description',
    renderFooter: (item) => {
      const age = item.ageRange;
      const prefs = item.preferences;
      const ints = item.interests;

      const hasAge = age && age.trim();
      const hasPreferences = Array.isArray(prefs) && prefs.length > 0;
      const hasInterests = Array.isArray(ints) && ints.length > 0;

      if (!hasAge && !hasPreferences && !hasInterests) {
        return null;
      }

      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {hasAge && (
            <Tag variant="primary" icon="🎂" size="compact">
              {age}
            </Tag>
          )}
          {hasPreferences && (
            <>
              {prefs.slice(0, 2).map((pref: string, idx: number) => (
                <Tag key={`pref-${idx}`} variant="secondary" icon="❤️" size="compact">
                  {pref}
                </Tag>
              ))}
              {prefs.length > 2 && (
                <Tag variant="secondary" size="compact">
                  +{prefs.length - 2} more
                </Tag>
              )}
            </>
          )}
          {hasInterests && (
            <>
              {ints.slice(0, 2).map((interest: string, idx: number) => (
                <Tag key={`int-${idx}`} variant="primary" icon="⭐" size="compact">
                  {interest}
                </Tag>
              ))}
              {ints.length > 2 && (
                <Tag variant="primary" size="compact">
                  +{ints.length - 2} more
                </Tag>
              )}
            </>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'tertiary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'audience.step.inputTitle' },
    inputDescription: { i18nKey: 'audience.step.inputDescription' },
    selectionTitle: { i18nKey: 'audience.step.selectionTitle' },
    selectionDescription: { i18nKey: 'audience.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'audience.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'audience.step.generateButtonText' }
  },

  panel: {
    icon: 'users',
    title: { i18nKey: 'audience.panel.title', default: 'Target Audience' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    style: { variant: 'tertiary', compact: false }
  },

  compression: {
    enabled: true,
    levels: ['low', 'mid', 'high'],
    defaultLevel: 'mid'
  }
};

export default audienceConfig;
