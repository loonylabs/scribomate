// src/lib/config/entities/genre.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { Genre } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Genre entity configuration.
 *
 * Note: Uses English internal keys (name, description, coreElements).
 * The multilingual AI system transforms LLM responses to these keys.
 */
export const genreConfig: EntityConfig<Genre> = {
  endpoint: '/ai/book-creator/genre',
  responseKey: 'genres',
  dependencies: [],

  fields: [
    {
      key: 'name', // Was: Genre_Name
      label: { i18nKey: 'genre.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'genre.field.name', default: 'Genre name...' }
      }
    },
    {
      key: 'description', // Was: Genre_Beschreibung
      label: { i18nKey: 'genre.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'genre.field.description', default: 'Genre description...' }
      }
    },
    {
      key: 'coreElements', // Was: Genre_Kernelemente
      label: { i18nKey: 'genre.field.coreElements' },
      fieldType: 'tags',
      step: { visible: true, order: 3 },
      panel: { visible: true, order: 3, style: { variant: 'tertiary', showCount: true } },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'genre.field.coreElements', default: 'Add a core element...' },
        style: { variant: 'tertiary' }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Genre',
    renderDescription: (item) => item.description || 'No description',
    renderFooter: (item) => {
      const elements = item.coreElements;

      if (!Array.isArray(elements) || elements.length === 0) {
        return null;
      }

      // Show first 4 elements, then "+X more"
      const maxItems = 4;
      const displayElements = elements.slice(0, maxItems);
      const hiddenCount = Math.max(0, elements.length - maxItems);

      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {displayElements.map((element: string, idx: number) => (
            <Tag key={idx} variant="tertiary" size="compact">
              {element}
            </Tag>
          ))}
          {hiddenCount > 0 && (
            <Tag variant="tertiary" size="compact">
              +{hiddenCount} more
            </Tag>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'tertiary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'genre.step.inputTitle' },
    inputDescription: { i18nKey: 'genre.step.inputDescription' },
    selectionTitle: { i18nKey: 'genre.step.selectionTitle' },
    selectionDescription: { i18nKey: 'genre.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'genre.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'genre.step.generateButtonText' }
  },

  panel: {
    icon: 'book-open',
    title: { i18nKey: 'genre.panel.title', default: 'Genre' },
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

export default genreConfig;
