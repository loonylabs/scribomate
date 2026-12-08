// src/lib/config/entities/narrative.config.ts
import type { EntityConfig } from './types';
import type { Narrative } from '@/types/ScribomateBookData';

/**
 * Narrative entity configuration.
 * Uses English internal keys.
 */
export const narrativeConfig: EntityConfig<Narrative> = {
  endpoint: '/ai/book-creator/narrative',
  responseKey: 'narratives',
  dependencies: ['genre', 'setting', 'audience', 'plot'],

  fields: [
    {
      key: 'name',
      label: { i18nKey: 'narrative.field.name' },
      fieldType: 'text',
      step: { visible: true, order: 1 },
      panel: { visible: true, order: 1, style: { variant: 'primary' } },
      edit: {
        editable: true,
        order: 1,
        isMultiline: false,
        placeholder: { i18nKey: 'narrative.field.name.placeholder', default: 'Narrative style name...' }
      }
    },
    {
      key: 'description',
      label: { i18nKey: 'narrative.field.description' },
      fieldType: 'textarea',
      step: { visible: true, order: 2 },
      panel: { visible: true, order: 2, isMultiline: true },
      edit: {
        editable: true,
        order: 2,
        isMultiline: true,
        placeholder: { i18nKey: 'narrative.field.description.placeholder', default: 'Describe the narrative style...' }
      }
    },
    {
      key: 'narrativeTechnique',
      label: { i18nKey: 'narrative.field.technique' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 3 },
      edit: {
        editable: true,
        order: 3,
        placeholder: { i18nKey: 'narrative.field.technique.placeholder', default: 'Storytelling technique...' }
      }
    },
    {
      key: 'temporalStructure',
      label: { i18nKey: 'narrative.field.timeStructure' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 4 },
      edit: {
        editable: true,
        order: 4,
        placeholder: { i18nKey: 'narrative.field.timeStructure.placeholder', default: 'Time structure...' }
      }
    },
    {
      key: 'perspective',
      label: { i18nKey: 'narrative.field.perspective' },
      fieldType: 'text',
      step: { visible: false },
      panel: { visible: true, order: 5 },
      edit: {
        editable: true,
        order: 5,
        placeholder: { i18nKey: 'narrative.field.perspective.placeholder', default: 'Point of view...' }
      }
    },
    {
      key: 'impact',
      label: { i18nKey: 'narrative.field.impact' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 6, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 6,
        objectEditor: {
          allowAddKeys: false,
          subFieldTypes: {
            readerExperience: 'textarea',
            narrativeStrengths: 'tags',
            challenges: 'tags'
          },
          subFieldLabels: {
            readerExperience: { i18nKey: 'narrative.field.impact.readerExperience', default: 'Reader Experience' },
            narrativeStrengths: { i18nKey: 'narrative.field.impact.narrativeStrengths', default: 'Narrative Strengths' },
            challenges: { i18nKey: 'narrative.field.impact.challenges', default: 'Challenges' }
          }
        }
      }
    },
    {
      key: 'styleElements',
      label: { i18nKey: 'narrative.field.stylisticElements' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 7, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 7,
        objectEditor: {
          allowAddKeys: false,
          subFieldTypes: {
            dialoguePortion: 'text',
            dialogueStyle: 'textarea',
            linguisticStyle: 'textarea',
            sentenceComplexity: 'text',
            rhythm: 'text'
          },
          subFieldLabels: {
            dialoguePortion: { i18nKey: 'narrative.field.styleElements.dialoguePortion', default: 'Dialogue Portion' },
            dialogueStyle: { i18nKey: 'narrative.field.styleElements.dialogueStyle', default: 'Dialogue Style' },
            linguisticStyle: { i18nKey: 'narrative.field.styleElements.linguisticStyle', default: 'Linguistic Style' },
            sentenceComplexity: { i18nKey: 'narrative.field.styleElements.sentenceComplexity', default: 'Sentence Complexity' },
            rhythm: { i18nKey: 'narrative.field.styleElements.rhythm', default: 'Rhythm' }
          }
        }
      }
    },
    {
      key: 'writingDefaults',
      label: { i18nKey: 'narrative.field.writingDefaults', default: 'Writing Defaults' },
      fieldType: 'object',
      step: { visible: false },
      panel: { visible: true, order: 8, style: { variant: 'tertiary' } },
      edit: {
        editable: true,
        order: 8,
        objectEditor: {
          allowAddKeys: false,
          subFieldTypes: {
            defaultSceneApproach: 'textarea',
            defaultPacing: 'text',
            defaultDetailLevel: 'text'
          },
          subFieldLabels: {
            defaultSceneApproach: { i18nKey: 'narrative.field.writingDefaults.defaultSceneApproach', default: 'Default Scene Approach' },
            defaultPacing: { i18nKey: 'narrative.field.writingDefaults.defaultPacing', default: 'Default Pacing' },
            defaultDetailLevel: { i18nKey: 'narrative.field.writingDefaults.defaultDetailLevel', default: 'Default Detail Level' }
          }
        }
      }
    }
  ],

  card: {
    renderTitle: (item) => item.name || 'Unnamed Narrative',
    renderDescription: (item) => item.description || 'No description',
    getIdentifier: (item) => item.name || item._id || '',
    style: { variant: 'tertiary', highlight: true }
  },

  step: {
    inputTitle: { i18nKey: 'narrative.step.inputTitle' },
    inputDescription: { i18nKey: 'narrative.step.inputDescription' },
    selectionTitle: { i18nKey: 'narrative.step.selectionTitle' },
    selectionDescription: { i18nKey: 'narrative.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'narrative.step.inputPlaceholder' },
    generateButtonText: { i18nKey: 'narrative.step.generateButtonText' }
  },

  panel: {
    icon: 'pen-tool',
    title: { i18nKey: 'narrative.panel.title', default: 'Narrative' },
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

export default narrativeConfig;
