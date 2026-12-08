// src/lib/config/entities/critiqueCategory.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { CritiqueCategoryResult } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Configuration for Critique Category entity
 * Displays granular quality analysis with 5 separate categories
 * User selects ONE category to focus on during rewrite
 * Ported from scribomate-frontend/src/config/entities/critiqueCategory.config.tsx
 */
export const critiqueCategoryConfig: EntityConfig<CritiqueCategoryResult> = {
  endpoint: '/ai/section-wizard/critique',
  responseKey: 'categories',
  dependencies: ['draft'],

  fields: [
    {
      key: 'score',
      label: { i18nKey: 'critiqueCategory.field.score', default: 'Quality Score' },
      fieldType: 'number',
      step: { visible: true, order: 1 },
      panel: {
        visible: true,
        order: 1,
        style: { variant: 'primary' }
      },
      edit: {
        editable: false,
        order: 1
      }
    },
    {
      key: 'issues',
      label: { i18nKey: 'critiqueCategory.field.issues', default: 'Issues Found' },
      fieldType: 'tags',
      step: { visible: true, order: 2 },
      panel: {
        visible: true,
        order: 2,
        isMultiline: true,
        style: { variant: 'danger', showCount: true }
      },
      edit: {
        editable: false,
        order: 2,
        isMultiline: true
      }
    },
    {
      key: 'examples',
      label: { i18nKey: 'critiqueCategory.field.examples', default: 'Examples from Text' },
      fieldType: 'tags',
      step: { visible: true, order: 3 },
      panel: {
        visible: true,
        order: 3,
        isMultiline: true,
        style: { variant: 'secondary', showCount: true, maxItems: 3 }
      },
      edit: {
        editable: false,
        order: 3,
        isMultiline: true
      }
    },
    {
      key: 'explanation',
      label: { i18nKey: 'critiqueCategory.field.explanation', default: 'Why This Score?' },
      fieldType: 'textarea',
      step: { visible: true, order: 4 },
      panel: {
        visible: true,
        order: 4,
        isMultiline: true,
        style: { variant: 'tertiary' }
      },
      edit: {
        editable: false,
        order: 4,
        isMultiline: true
      }
    },
    {
      key: 'suggestions',
      label: { i18nKey: 'critiqueCategory.field.suggestions', default: 'How to Improve' },
      fieldType: 'tags',
      step: { visible: true, order: 5 },
      panel: {
        visible: true,
        order: 5,
        isMultiline: true,
        style: { variant: 'success', showCount: true }
      },
      edit: {
        editable: false,
        order: 5,
        isMultiline: true
      }
    }
  ],

  card: {
    renderTitle: (item) => {
      // Show category label with score
      return `${item.categoryLabel} (${item.score}/10)`;
    },
    renderDescription: (item) => {
      // Show explanation
      return item.explanation || 'No explanation available';
    },
    renderFooter: (item) => {
      const hasIssues = Array.isArray(item.issues) && item.issues.length > 0;
      const hasSuggestions = Array.isArray(item.suggestions) && item.suggestions.length > 0;
      const hasExamples = Array.isArray(item.examples) && item.examples.length > 0;

      // Determine score color/variant
      let scoreVariant: 'success' | 'warning' | 'danger' = 'success';
      if (item.score < 5) {
        scoreVariant = 'danger';
      } else if (item.score < 7) {
        scoreVariant = 'warning';
      }

      return (
        <div className="flex flex-col gap-2 mt-2">
          {/* Score indicator */}
          <div className="flex flex-row gap-2 items-center flex-wrap">
            <Tag variant={scoreVariant} size="compact" icon="chart-bar">
              Score: {item.score}/10
            </Tag>
            {hasIssues && (
              <Tag variant="danger" size="compact" icon="alert-circle">
                {item.issues.length} {item.issues.length === 1 ? 'Issue' : 'Issues'}
              </Tag>
            )}
            {hasSuggestions && (
              <Tag variant="success" size="compact" icon="lightbulb">
                {item.suggestions.length} {item.suggestions.length === 1 ? 'Suggestion' : 'Suggestions'}
              </Tag>
            )}
          </div>

          {/* Preview first issue */}
          {hasIssues && (
            <div className="text-sm text-red-600 dark:text-red-400 border-l-2 border-red-500 pl-2">
              {item.issues[0]}
              {item.issues.length > 1 && ` (+${item.issues.length - 1} more)`}
            </div>
          )}

          {/* Preview first example */}
          {hasExamples && item.examples[0] && (
            <div className="text-xs text-text-secondary italic border-l-2 border-gray-400 pl-2">
              &quot;{item.examples[0].substring(0, 80)}{item.examples[0].length > 80 ? '...' : ''}&quot;
            </div>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.id,
    style: {
      variant: 'primary',
      highlight: true
    }
  },

  step: {
    inputTitle: { i18nKey: 'critiqueCategory.step.inputTitle', default: 'Analyze Draft Quality' },
    inputDescription: {
      i18nKey: 'critiqueCategory.step.inputDescription',
      default: 'AI will analyze your draft in 5 quality categories. Optional: Add specific analysis instructions.'
    },
    selectionTitle: { i18nKey: 'critiqueCategory.step.selectionTitle', default: 'Select Category to Improve' },
    selectionDescription: {
      i18nKey: 'critiqueCategory.step.selectionDescription',
      default: 'Choose ONE category to focus on during rewrite. The rewrite will ONLY improve this aspect.'
    },
    inputPlaceholder: {
      i18nKey: 'critiqueCategory.step.inputPlaceholder',
      default: 'Optional: Specific aspects to analyze (e.g., "Focus on dialogue quality")...'
    },
    generateButtonText: { i18nKey: 'critiqueCategory.step.generateButtonText', default: 'Analyze Draft' },
    nextButtonText: { i18nKey: 'critiqueCategory.step.nextButtonText', default: 'Proceed to Rewrite' },
    promptRequired: false,
    autoSelectFirstResult: true
  },

  panel: {
    icon: 'clipboard-check',
    title: { i18nKey: 'critiqueCategory.panel.title', default: 'Quality Analysis' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    style: {
      variant: 'primary',
      compact: false
    }
  },

  defaultSort: {
    field: 'score',
    order: 'asc'
  }
};

export default critiqueCategoryConfig;
