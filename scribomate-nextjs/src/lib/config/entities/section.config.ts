// src/lib/config/entities/section.config.ts
import type { EntityConfig } from './types';
import type { Section } from '@/types/ScribomateBookData';

/**
 * Section entity configuration.
 * Uses English internal keys (name, description).
 */
export const sectionConfig: EntityConfig<Section> = {
  endpoint: '/ai/book-creator/section',
  responseKey: 'sections',
  dependencies: ['genre', 'setting', 'plot', 'narrative', 'character'],

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'section.field.name', default: 'Section title' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        placeholder: { i18nKey: 'section.field.name.placeholder', default: 'Section title...' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'section.field.description', default: 'Description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'section.field.description.placeholder', default: 'Describe the section...' }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || '',
    renderDescription: (item) => item.description || '',
    getIdentifier: (item) => item._id || item.name || ''
  },

  step: {
    inputTitle: { i18nKey: 'section.step.inputTitle', default: 'Describe next sections' },
    inputDescription: { i18nKey: 'section.step.inputDescription', default: 'Tell the AI what sections you need.' },
    selectionTitle: { i18nKey: 'section.step.selectionTitle', default: 'Select sections' },
    selectionDescription: { i18nKey: 'section.step.selectionDescription', default: 'Pick one or more sections.' },
    inputPlaceholder: { i18nKey: 'section.step.inputPlaceholder', default: 'e.g. three key sections...' },
    generateButtonText: { i18nKey: 'section.step.generateButtonText', default: 'Generate sections' }
  },

  panel: {
    icon: 'file-text',
    title: { i18nKey: 'section.panel.title', default: 'Sections' },
    allowMultiSelection: true,
    collapsible: true,
    defaultCollapsed: false,
    requiredForPageCreation: true,
    sortable: true,
    style: { variant: 'primary' }
  }
};

export default sectionConfig;
