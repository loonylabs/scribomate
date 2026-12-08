// src/lib/config/entities/plot.config.ts
import type { EntityConfig } from './types';
import type { Plot } from '@/types/ScribomateBookData';

/**
 * Plot entity configuration.
 * Uses English internal keys (name, description, keyMoments).
 */
export const plotConfig: EntityConfig<Plot> = {
  endpoint: '/ai/book-creator/plot',
  responseKey: 'plots',
  dependencies: ['genre', 'setting', 'audience', 'character'],  // Added 'character' - plot now comes after character

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'plot.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'secondary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'plot.field.name.placeholder', default: 'Plot title...' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'plot.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'plot.field.description.placeholder', default: 'Plot description...' }
      }
    },
    {
      key: 'keyMoments',
      label: { i18nKey: 'plot.field.keyMoments' },
      fieldType: 'tags',
      step: { visible: false },
      panel: { visible: true, order: 3, style: { variant: 'tertiary', showCount: true, maxItems: 5 } },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'plot.field.keyMoments.placeholder', default: 'Add a key moment...' },
        style: { variant: 'tertiary' }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Plot',
    renderDescription: (item) => item.description || 'No description',
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'secondary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'plot.step.inputTitle' },
    inputDescription: { i18nKey: 'plot.step.inputDescription' },
    selectionTitle: { i18nKey: 'plot.step.selectionTitle' },
    selectionDescription: { i18nKey: 'plot.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'plot.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'plot.step.generateButtonText' }
  },

  panel: {
    icon: 'git-branch',
    title: { i18nKey: 'plot.panel.title', default: 'Plot' },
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

export default plotConfig;
