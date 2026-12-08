// src/lib/config/entities/worldLore.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { WorldLore } from '@/types/world-lore.types';
import { Tag } from '@/components/design-system/Tag';

/**
 * WorldLore entity configuration for Book Creator.
 *
 * WorldLore establishes world-level consistency:
 * - premise: Core premise of the world
 * - rules: Constraints that govern the world
 * - places: Significant locations
 * - namingConventions: Patterns for naming
 *
 * @since WorldLore Feature - Enhanced World Building
 */
export const worldLoreConfig: EntityConfig<WorldLore> = {
  endpoint: '/ai/world-lore/create',
  responseKey: 'worldLore',
  dependencies: ['genre'],

  fields: [
    {
      key: 'premise',
      label: { i18nKey: 'worldLore.field.premise' },
      fieldType: 'textarea',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, isMultiline: true },
      edit: {
        editable: true,
        order: 1,
        isMultiline: true,
        placeholder: { i18nKey: 'worldLore.field.premise.placeholder', default: 'The core premise of your world...' },
      },
    },
    {
      key: 'rules',
      label: { i18nKey: 'worldLore.field.rules' },
      fieldType: 'custom',
      step: { visible: true, order: 2 },
      // Hidden in panel - complex array structure not supported by generic FieldRenderer
      // Rules are shown summarized in EntityCard footer (categories as tags)
      panel: { visible: false, order: 2, style: { variant: 'secondary' } },
      edit: {
        editable: true,
        order: 2,
        placeholder: { i18nKey: 'worldLore.field.rules.placeholder', default: 'Add a world rule...' },
      },
    },
    {
      key: 'places',
      label: { i18nKey: 'worldLore.field.places' },
      fieldType: 'custom',
      step: { visible: true, order: 3 },
      // Hidden in panel - complex array structure not supported by generic FieldRenderer
      // Places count is shown in EntityCard description
      panel: { visible: false, order: 3, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'worldLore.field.places.placeholder', default: 'Add a significant place...' },
      },
    },
    {
      key: 'namingConventions',
      label: { i18nKey: 'worldLore.field.namingConventions' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 4 },
      edit: {
        editable: true,
        order: 4,
      },
    },
  ],

  card: {
    renderTitle: (item) => {
      // Extract a short title from premise
      const premise = item.premise || '';
      if (premise.length <= 50) return premise || 'World Lore';
      return premise.substring(0, 47) + '...';
    },
    renderDescription: (item) => {
      const ruleCount = item.rules?.length || 0;
      const placeCount = item.places?.length || 0;
      return `${ruleCount} rule${ruleCount !== 1 ? 's' : ''}, ${placeCount} place${placeCount !== 1 ? 's' : ''}`;
    },
    renderFooter: (item) => {
      const rules = item.rules || [];

      if (rules.length === 0) {
        return null;
      }

      // Show first 3 rule categories as tags
      const categories = [...new Set(rules.map((r) => r.category))].slice(0, 3);

      return (
        <div className="flex flex-wrap gap-2 mt-2">
          {categories.map((category, idx) => (
            <Tag key={idx} variant="secondary" size="compact">
              {category}
            </Tag>
          ))}
          {rules.length > 3 && (
            <Tag variant="secondary" size="compact">
              +{rules.length - 3} more
            </Tag>
          )}
        </div>
      );
    },
    getIdentifier: (item) => item.premise?.substring(0, 30) || 'world-lore',
    style: { variant: 'secondary', highlight: true },
  },

  step: {
    inputTitle: { i18nKey: 'worldLore.step.inputTitle' },
    inputDescription: { i18nKey: 'worldLore.step.inputDescription' },
    selectionTitle: { i18nKey: 'worldLore.step.selectionTitle' },
    selectionDescription: { i18nKey: 'worldLore.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'worldLore.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'worldLore.step.generateButtonText' },
  },

  panel: {
    icon: 'globe',
    title: { i18nKey: 'worldLore.panel.title', default: 'World Lore' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    style: { variant: 'secondary', compact: false },
  },

  compression: {
    enabled: false, // WorldLore doesn't need compression - it's world-level context
    levels: ['low', 'mid', 'high'],
    defaultLevel: 'mid',
  },
};

export default worldLoreConfig;
