// src/lib/config/entities/setting.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { Setting } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Setting entity configuration.
 * Uses English internal keys (name, description, location, timePeriod, atmosphere).
 */
export const settingConfig: EntityConfig<Setting> = {
  endpoint: '/ai/book-creator/setting',
  responseKey: 'settings',
  dependencies: ['genre'],

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'setting.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'setting.field.name.placeholder', default: 'Setting name...' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'setting.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'setting.field.description.placeholder', default: 'Setting description...' }
      }
    },
    {
      key: 'location',
      label: { i18nKey: 'setting.field.location' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 3 },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'setting.field.location.placeholder', default: 'Location...' }
      }
    },
    {
      key: 'timePeriod',
      label: { i18nKey: 'setting.field.time' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 4 },
      edit: {
        editable: true,
        order: 4,
        placeholder: { i18nKey: 'setting.field.time.placeholder', default: 'Time period...' }
      }
    },
    {
      key: 'atmosphere',
      label: { i18nKey: 'setting.field.atmosphere' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 5, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 5,
        objectEditor: {
          allowAddKeys: false,
          subFieldTypes: {
            mood: 'textarea',
            sensoryDetails: 'tags',
            thematicElements: 'tags'
          },
          subFieldLabels: {
            mood: { i18nKey: 'setting.field.atmosphere.mood', default: 'Mood' },
            sensoryDetails: { i18nKey: 'setting.field.atmosphere.sensoryDetails', default: 'Sensory Details' },
            thematicElements: { i18nKey: 'setting.field.atmosphere.thematicElements', default: 'Thematic Elements' }
          }
        }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Setting',
    renderDescription: (item) => item.description || 'No description',
    renderFooter: (item) => {
      const location = item.location;
      const time = item.timePeriod;
      const mood = item.atmosphere?.mood;

      const hasLocation = location && location.trim();
      const hasTime = time && time.trim();
      const hasMood = mood && mood.trim();

      if (!hasLocation && !hasTime && !hasMood) {
        return null;
      }

      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {hasLocation && (
            <Tag variant="secondary" icon="📍" size="compact">
              {location}
            </Tag>
          )}
          {hasTime && (
            <Tag variant="secondary" icon="🕐" size="compact">
              {time}
            </Tag>
          )}
          {hasMood && (
            <Tag variant="secondary" icon="🎭" size="compact">
              {mood}
            </Tag>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'secondary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'setting.step.inputTitle' },
    inputDescription: { i18nKey: 'setting.step.inputDescription' },
    selectionTitle: { i18nKey: 'setting.step.selectionTitle' },
    selectionDescription: { i18nKey: 'setting.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'setting.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'setting.step.generateButtonText' }
  },

  panel: {
    icon: 'map-pin',
    title: { i18nKey: 'setting.panel.title', default: 'Setting' },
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

export default settingConfig;
