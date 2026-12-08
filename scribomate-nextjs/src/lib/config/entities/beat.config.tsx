// src/lib/config/entities/beat.config.tsx
import React from 'react';
import type { EntityConfig } from './types';
import type { BeatSuggestion, SectionBeat } from '@/types/ScribomateBookData';
import { Tag } from '@/components/design-system/Tag';

/**
 * Configuration for Section Beat entity for section creation wizard
 * Supports both SectionBeat and BeatSuggestion objects
 * Ported from scribomate-frontend/src/config/entities/beat.config.tsx
 */
export const beatConfig: EntityConfig<BeatSuggestion | SectionBeat | any> = {
  endpoint: '/ai/beat/create',
  responseKey: 'beats',
  dependencies: [],

  fields: [
    // Top-level fields on BeatSuggestion (not nested in beat object)
    {
      key: 'description',
      label: { i18nKey: 'beat.field.description', default: 'Description' },
      fieldType: 'textarea',
      step: { visible: true, order: 1 },
      panel: {
        visible: true,
        order: 1,
        isMultiline: true,
        style: { variant: 'primary' }
      },
      edit: {
        editable: true,
        order: 1,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.description.placeholder', default: 'What makes this beat unique?' }
      }
    },
    // Nested fields in beat object
    {
      key: 'beat.goal',
      label: { i18nKey: 'beat.field.goal', default: 'Goal' },
      fieldType: 'textarea',
      step: { visible: true, order: 3 },
      panel: {
        visible: true,
        order: 3,
        isMultiline: true,
        style: { variant: 'primary' }
      },
      edit: {
        editable: true,
        order: 3,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.goal.placeholder', default: 'What does this scene aim to achieve?' }
      }
    },
    {
      key: 'beat.conflict',
      label: { i18nKey: 'beat.field.conflict', default: 'Conflict' },
      fieldType: 'textarea',
      step: { visible: true, order: 4 },
      panel: {
        visible: true,
        order: 4,
        isMultiline: true,
        style: { variant: 'secondary' }
      },
      edit: {
        editable: true,
        order: 4,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.conflict.placeholder', default: 'What tension or conflict drives this scene?' }
      }
    },
    {
      key: 'beat.turn',
      label: { i18nKey: 'beat.field.turn', default: 'Turn' },
      fieldType: 'textarea',
      step: { visible: true, order: 5 },
      panel: {
        visible: true,
        order: 5,
        isMultiline: true,
        style: { variant: 'tertiary' }
      },
      edit: {
        editable: true,
        order: 5,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.turn.placeholder', default: 'What is the turning point or change?' }
      }
    },
    {
      key: 'beat.contentBullets',
      label: { i18nKey: 'beat.field.contentBullets', default: 'Content Bullets' },
      fieldType: 'tags',
      step: { visible: true, order: 6 },
      panel: {
        visible: true,
        order: 6,
        isMultiline: true,
        style: { variant: 'primary', showCount: true }
      },
      edit: {
        editable: true,
        order: 6,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.contentBullets.placeholder', default: 'Action points (4-6 words each)' }
      }
    },
    {
      key: 'beat.location',
      label: { i18nKey: 'beat.field.location', default: 'Location' },
      fieldType: 'text',
      step: { visible: true, order: 7 },
      panel: {
        visible: true,
        order: 7,
        style: { variant: 'secondary' }
      },
      edit: {
        editable: true,
        order: 7,
        isMultiline: false,
        placeholder: { i18nKey: 'beat.field.location.placeholder', default: 'Where does this scene take place?' }
      }
    },
    {
      key: 'beat.transition',
      label: { i18nKey: 'beat.field.transition', default: 'Transition' },
      fieldType: 'textarea',
      step: { visible: true, order: 8 },
      panel: {
        visible: true,
        order: 8,
        isMultiline: true,
        style: { variant: 'warning' }
      },
      edit: {
        editable: true,
        order: 8,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.transition.placeholder', default: 'How does this section transition to the next?' }
      }
    },
    {
      key: 'beat.characters',
      label: { i18nKey: 'beat.field.characters', default: 'Characters' },
      fieldType: 'tags',
      step: { visible: true, order: 9 },
      panel: {
        visible: true,
        order: 9,
        style: { variant: 'tertiary', showCount: true, maxItems: 5 }
      },
      edit: {
        editable: true,
        order: 9,
        placeholder: { i18nKey: 'beat.field.characters.placeholder', default: 'Who is involved in this scene?' }
      }
    },
    // Scene-style fields for detailed writing guidance
    {
      key: 'beat.scenePacing',
      label: { i18nKey: 'beat.field.scenePacing', default: 'Scene Pacing' },
      fieldType: 'text',
      step: { visible: false, order: 10 },
      panel: {
        visible: true,
        order: 10,
        style: { variant: 'secondary' }
      },
      edit: {
        editable: true,
        order: 10,
        placeholder: { i18nKey: 'beat.field.scenePacing.placeholder', default: 'e.g., slow and contemplative, fast-paced' }
      }
    },
    {
      key: 'beat.sceneDetailLevel',
      label: { i18nKey: 'beat.field.sceneDetailLevel', default: 'Detail Level' },
      fieldType: 'text',
      step: { visible: false, order: 11 },
      panel: {
        visible: true,
        order: 11,
        style: { variant: 'secondary' }
      },
      edit: {
        editable: true,
        order: 11,
        placeholder: { i18nKey: 'beat.field.sceneDetailLevel.placeholder', default: 'e.g., sensory rich, focused on dialogue' }
      }
    },
    {
      key: 'beat.sceneEmotionalTone',
      label: { i18nKey: 'beat.field.sceneEmotionalTone', default: 'Emotional Tone' },
      fieldType: 'text',
      step: { visible: false, order: 12 },
      panel: {
        visible: true,
        order: 12,
        style: { variant: 'primary' }
      },
      edit: {
        editable: true,
        order: 12,
        placeholder: { i18nKey: 'beat.field.sceneEmotionalTone.placeholder', default: 'e.g., melancholic, hopeful, tense' }
      }
    },
    {
      key: 'beat.sceneApproach',
      label: { i18nKey: 'beat.field.sceneApproach', default: 'Scene Approach' },
      fieldType: 'text',
      step: { visible: false, order: 13 },
      panel: {
        visible: true,
        order: 13,
        style: { variant: 'tertiary' }
      },
      edit: {
        editable: true,
        order: 13,
        placeholder: { i18nKey: 'beat.field.sceneApproach.placeholder', default: 'e.g., inner monologue, dialogue-driven' }
      }
    },
    {
      key: 'beat.sceneFocus',
      label: { i18nKey: 'beat.field.sceneFocus', default: 'Scene Focus' },
      fieldType: 'textarea',
      step: { visible: false, order: 14 },
      panel: {
        visible: true,
        order: 14,
        isMultiline: true,
        style: { variant: 'warning' }
      },
      edit: {
        editable: true,
        order: 14,
        isMultiline: true,
        placeholder: { i18nKey: 'beat.field.sceneFocus.placeholder', default: 'What should this scene emphasize?' }
      }
    },
    {
      key: 'beat.sceneProseStyle',
      label: { i18nKey: 'beat.field.sceneProseStyle', default: 'Prose Style' },
      fieldType: 'text',
      step: { visible: false, order: 15 },
      panel: {
        visible: true,
        order: 15,
        style: { variant: 'tertiary' }
      },
      edit: {
        editable: true,
        order: 15,
        placeholder: { i18nKey: 'beat.field.sceneProseStyle.placeholder', default: 'Sentence structure, language rhythm, vocabulary' }
      }
    },
  ],

  card: {
    renderTitle: (item) => {
      // Use the beat.goal from BeatSuggestion or direct Beat objects
      const goal = item.beat?.goal || item.goal;
      if (goal) return goal;
      // Fallback if no goal available
      return 'Beat';
    },
    renderDescription: (item) => {
      // Use the beat.conflict from BeatSuggestion or direct Beat objects
      const conflict = item.beat?.conflict || item.conflict;
      if (conflict) return conflict;
      // Fallback to generic description if no conflict available
      return item.description || '';
    },
    renderFooter: (item) => {
      // Get beat data from BeatSuggestion or direct Beat objects
      const beat = item.beat || item;
      const contentBullets = beat.contentBullets;
      const location = beat.location;
      const characters = beat.characters;
      const transition = beat.transition;
      const turn = beat.turn;

      // Check if we have data to display
      const hasContentBullets = Array.isArray(contentBullets) && contentBullets.length > 0;
      const hasCharacters = Array.isArray(characters) && characters.length > 0;
      const hasLocation = location && location.trim();
      const hasTurn = turn && turn.trim();
      const hasTransition = transition && transition.trim();

      if (!hasContentBullets && !hasCharacters && !hasLocation && !hasTurn && !hasTransition) {
        return null;
      }

      return (
        <div className="flex flex-col gap-2 mt-2">
          {/* Content bullets as primary feature */}
          {hasContentBullets && (
            <div className="bg-blue-500/10 rounded p-2 border-l-2 border-blue-400">
              <div className="text-xs font-semibold text-blue-500 mb-1">
                Handlungsablauf
              </div>
              <ul className="text-xs space-y-1 list-none">
                {contentBullets.slice(0, 5).map((bullet: string, idx: number) => (
                  <li key={idx} className="flex items-start">
                    <span className="mr-1 text-blue-500">•</span>
                    <span>{bullet}</span>
                  </li>
                ))}
                {contentBullets.length > 5 && (
                  <li className="text-blue-500 italic text-xs">
                    +{contentBullets.length - 5} weitere Punkte
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* First row: Characters and Location tags */}
          <div className="flex flex-row gap-2 flex-wrap">
            {hasCharacters && (
              <>
                {characters.slice(0, 3).map((char: string, idx: number) => (
                  <Tag key={`char-${idx}`} variant="tertiary" size="compact">
                    <span className="mr-1">👥</span>{char}
                  </Tag>
                ))}
                {characters.length > 3 && (
                  <Tag variant="tertiary" size="compact">
                    +{characters.length - 3} more
                  </Tag>
                )}
              </>
            )}
            {hasLocation && (
              <Tag variant="secondary" size="compact">
                <span className="mr-1">📍</span>{location}
              </Tag>
            )}
          </div>

          {/* Second row: Turn (if available) */}
          {hasTurn && (
            <div className="flex flex-row gap-2 flex-wrap">
              <Tag variant="primary" size="compact">
                <span className="mr-1">🔄</span>{turn}
              </Tag>
            </div>
          )}

          {/* Third row: Transition (if available) */}
          {hasTransition && (
            <div className="border-l-2 border-orange-400 pl-2">
              <Tag variant="warning" size="compact">
                <span className="mr-1">➡️</span>{transition}
              </Tag>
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
    inputTitle: { i18nKey: 'beat.step.inputTitle' },
    inputDescription: { i18nKey: 'beat.step.inputDescription' },
    selectionTitle: { i18nKey: 'beat.step.selectionTitle' },
    selectionDescription: { i18nKey: 'beat.step.selectionDescription' },
    inputPlaceholder: { i18nKey: 'beat.step.inputPlaceholder', default: 'Optional: Additional instructions for beat generation...' },
    generateButtonText: { i18nKey: 'beat.step.generateButtonText' },
    nextButtonText: { i18nKey: 'beat.step.nextButtonText' },
    promptRequired: false
  },

  panel: {
    icon: 'music',
    title: { i18nKey: 'beat.panel.title', default: 'Story Beats' },
    allowMultiSelection: false,
    collapsible: true,
    defaultCollapsed: false,
    style: {
      variant: 'primary',
      compact: false
    }
  }
};

export default beatConfig;
