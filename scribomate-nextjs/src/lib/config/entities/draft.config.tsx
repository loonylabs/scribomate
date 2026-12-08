// src/lib/config/entities/draft.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { SectionDraft } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Configuration for Section Draft entity for section creation wizard
 * Ported from scribomate-frontend/src/config/entities/draft.config.tsx
 */
export const draftConfig: EntityConfig<SectionDraft> = {
  endpoint: '/ai/draft/create',
  responseKey: 'drafts',
  dependencies: ['beat'],

  fields: [
    {
      key: 'title',
      label: { i18nKey: 'draft.field.title' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: {
        visible: true,
        order: 1,
        style: { variant: 'primary' }
      },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'draft.field.title.placeholder', default: 'Enter section title...' }
      }
    },
    {
      key: 'content',
      label: { i18nKey: 'draft.field.content' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: {
        visible: true,
        order: 2,
        isMultiline: true,
        style: { variant: 'secondary' }
      },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'draft.field.content.placeholder', default: 'Section content...' }
      },
      contentViewer: {
        enabled: true,
        fieldKey: 'content',
        readButtonIcon: 'file-text',
        writeButtonIcon: 'edit',
        readButtonLabel: { i18nKey: 'draft.contentViewer.readButton', default: 'View' },
        writeButtonLabel: { i18nKey: 'draft.contentViewer.writeButton', default: 'Edit' },
        aiRewriteEnabled: true
      }
    },
    {
      key: 'approach',
      label: { i18nKey: 'draft.field.approach', default: 'Approach' },
      fieldType: 'text',
      step: { visible: true, order: 3 },
      panel: {
        visible: true,
        order: 3,
        style: { variant: 'tertiary' }
      },
      edit: {
        editable: false,
        order: 3
      }
    },
    {
      key: 'generatedAt',
      label: { i18nKey: 'draft.field.generatedAt' },
      fieldType: 'text',
      step: { visible: false, order: 5 },
      panel: {
        visible: true,
        order: 5,
        style: { variant: 'tertiary' }
      },
      edit: {
        editable: false,
        order: 5
      }
    }
  ],

  card: {
    renderTitle: (item) => item.title || 'Draft',
    renderDescription: (item) => {
      const preview = item.content?.substring(0, 300) || '';
      return preview + (item.content && item.content.length > 300 ? '...' : '');
    },
    renderFooter: (item) => (
      <div className="flex flex-row gap-2 items-center mt-2 pt-2 border-t border-border">
        <Tag variant="tertiary" size="compact">
          {item.content?.length || 0} chars
        </Tag>
        {item.generatedAt && (
          <Tag variant="tertiary" size="compact">
            {new Date(item.generatedAt).toLocaleTimeString()}
          </Tag>
        )}
      </div>
    ),
    getIdentifier: (item) => item.id,
    style: {
      variant: 'secondary',
      highlight: true
    }
  },

  step: {
    inputTitle: { i18nKey: 'draft.step.inputTitle' },
    inputDescription: { i18nKey: 'draft.step.inputDescription' },
    selectionTitle: { i18nKey: 'draft.step.selectionTitle' },
    selectionDescription: { i18nKey: 'draft.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'draft.step.inputPlaceholder', default: 'Optional: Additional instructions for draft generation...' },
    generateButtonText: { i18nKey: 'draft.step.generateButtonText' },
    nextButtonText: { i18nKey: 'draft.step.nextButtonText' },
    promptRequired: false,
    hidePromptInput: true // Drafts don't need prompt - they use the selected beat
  },

  panel: {
    icon: 'file-edit',
    title: { i18nKey: 'draft.panel.title', default: 'Section Drafts' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    style: {
      variant: 'secondary',
      compact: false
    }
  }
};

export default draftConfig;
