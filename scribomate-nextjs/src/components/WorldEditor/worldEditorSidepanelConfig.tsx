// src/components/WorldEditor/worldEditorSidepanelConfig.tsx
/**
 * Sidepanel configuration factory for the World Editor page.
 * Uses 'custom' render strategy with the WorldEditorNavigationContent component.
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { Library } from 'lucide-react';
import type { SidepanelConfig } from '@/components/layout/UnifiedSidepanel/types';
import { WorldEditorNavigationContent } from './navigation/WorldEditorNavigationContent';
import type { WorldEditorPanel } from '@/lib/hooks/worldEditor';
import type { Character, Entity } from '@/types/ScribomateBookData';
import type { Series } from '@/types/series.types';
import type { WorldLore } from '@/types/world-lore.types';

/**
 * Data shape for the World Editor sidepanel.
 */
export interface WorldEditorSidepanelData {
  navigation: {
    series: Series[];
    isLoadingSeries: boolean;
    onCreateSeries: () => void;
    characters: Character[];
    characterEntities: Entity[];
    isLoadingCharacters: boolean;
    selectedCharacterId: string | null;
    onSelectCharacter: (characterId: string) => void;
    onCreateCharacter: () => void;
    worldLore: WorldLore | null;
    isLoadingWorldLore: boolean;
    expandedPanel: WorldEditorPanel | null;
    onTogglePanel: (panel: WorldEditorPanel) => void;
  };
}

/**
 * Creates the sidepanel configuration for World Editor.
 */
export function createWorldEditorSidepanelConfig(): SidepanelConfig {
  return {
    tabs: {
      navigation: {
        icon: Library,
        labelKey: 'worldEditor.sidepanel.navigation',
        defaultLabel: 'Navigation',
      },
    },
    defaultTab: 'navigation',
    tabStyling: {
      fullWidth: true,
      borderThickness: 4,
      useGradientText: true,
    },
    panels: {
      navigation: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const props = data as WorldEditorSidepanelData['navigation'];
          return (
            <WorldEditorNavigationContent
              series={props.series}
              isLoadingSeries={props.isLoadingSeries}
              onCreateSeries={props.onCreateSeries}
              characters={props.characters}
              characterEntities={props.characterEntities}
              isLoadingCharacters={props.isLoadingCharacters}
              selectedCharacterId={props.selectedCharacterId}
              onSelectCharacter={props.onSelectCharacter}
              onCreateCharacter={props.onCreateCharacter}
              worldLore={props.worldLore}
              isLoadingWorldLore={props.isLoadingWorldLore}
              expandedPanel={props.expandedPanel}
              onTogglePanel={props.onTogglePanel}
            />
          );
        },
      },
    },
  };
}

/**
 * Creates the sidepanel data for World Editor.
 */
export function createWorldEditorSidepanelData(
  props: WorldEditorSidepanelData['navigation']
): WorldEditorSidepanelData {
  return {
    navigation: props,
  };
}
