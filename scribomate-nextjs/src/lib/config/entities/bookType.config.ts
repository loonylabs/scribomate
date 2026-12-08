// src/lib/config/entities/bookType.config.ts
import type { EntityConfig } from './types';

// BookType wrapper interface for config compatibility
interface BookTypeWrapper {
  type: string;
}

// BookType values - must match BookType enum in shared/config/book-types.config.ts
export const BOOK_TYPE_VALUES = [
  'childrens_book',
  'young_adult',
  'novel',
] as const;

export const bookTypeConfig: EntityConfig<BookTypeWrapper> = {
  endpoint: '', // Not needed for BookType since it uses predefined options
  responseKey: 'bookType',
  dependencies: [],

  fields: [
    {
      key: 'type',
      label: { i18nKey: 'bookType.field.type', default: 'Type' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: false, // BookType is not editable in the panel
        order: 1,
        isMultiline: false,
      }
    }
  ],

  card: {
    // Returns the type value - components should translate with t(`bookType.types.${type}`)
    renderTitle: (item) => {
      if (!item) return '';
      const type = typeof item === 'string' ? item : item.type;
      return type || '';
    },
    // Returns the type value for description lookup - components should translate with t(`bookType.descriptions.${type}`)
    renderDescription: (item) => {
      if (!item) return '';
      const type = typeof item === 'string' ? item : item.type;
      return type || '';
    },
    getIdentifier: (item) => typeof item === 'string' ? item : item?.type ?? ''
  },

  step: {
    inputTitle: { i18nKey: 'bookType.step.inputTitle', default: 'Select Book Type' },
    inputDescription: { i18nKey: 'bookType.step.inputDescription', default: 'Choose the type of book you want to create.' },
    selectionTitle: { i18nKey: 'bookType.step.selectionTitle', default: 'Book Types' },
    selectionDescription: { i18nKey: 'bookType.step.selectionDescription', default: 'Select a format for your book.' }
  },

  panel: {
    icon: 'book-open-outline',
    title: { i18nKey: 'bookType.panel.title', default: 'Book Type' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    requiredForPageCreation: true,
    style: {
      variant: 'primary',
      compact: false
    }
  }
};

export default bookTypeConfig;
