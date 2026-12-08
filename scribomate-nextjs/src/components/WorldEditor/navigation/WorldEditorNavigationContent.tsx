'use client';

/**
 * WorldEditorNavigationContent - Container for navigation panels in the sidepanel
 *
 * Contains 3 collapsible panels:
 * - Series: List with click-to-navigate to Series Manager
 * - Characters: List with click-to-select (shows details in left column)
 * - World Lore: Info panel (read-only summary)
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { SeriesNavigationPanel } from './SeriesNavigationPanel';
import { CharactersNavigationPanel } from './CharactersNavigationPanel';
import { WorldLoreNavigationPanel } from './WorldLoreNavigationPanel';
import type { WorldEditorPanel } from '@/lib/hooks/worldEditor';
import type { Character, Entity } from '@/types/ScribomateBookData';
import type { Series } from '@/types/series.types';
import type { WorldLore } from '@/types/world-lore.types';

interface WorldEditorNavigationContentProps {
  /** Series list for this world */
  series: Series[];
  /** Whether series are loading */
  isLoadingSeries?: boolean;
  /** Callback to create a new series */
  onCreateSeries: () => void;

  /** Character list for this world */
  characters: Character[];
  /** Character entities (for image data) */
  characterEntities?: Entity[];
  /** Whether characters are loading */
  isLoadingCharacters?: boolean;
  /** Currently selected character ID */
  selectedCharacterId: string | null;
  /** Callback when a character is selected */
  onSelectCharacter: (characterId: string) => void;
  /** Callback to create a new character */
  onCreateCharacter: () => void;

  /** WorldLore data (null if not yet created) */
  worldLore: WorldLore | null;
  /** Whether WorldLore is loading */
  isLoadingWorldLore?: boolean;

  /** Currently expanded panel (null = all collapsed) */
  expandedPanel: WorldEditorPanel | null;
  /** Toggle panel expansion */
  onTogglePanel: (panel: WorldEditorPanel) => void;
}

export const WorldEditorNavigationContent: React.FC<WorldEditorNavigationContentProps> = ({
  series,
  isLoadingSeries,
  onCreateSeries,
  characters,
  characterEntities,
  isLoadingCharacters,
  selectedCharacterId,
  onSelectCharacter,
  onCreateCharacter,
  worldLore,
  isLoadingWorldLore,
  expandedPanel,
  onTogglePanel,
}) => {
  return (
    <div className="p-4 space-y-2">
      {/* Series Panel */}
      <SeriesNavigationPanel
        series={series}
        isLoading={isLoadingSeries}
        onCreateSeries={onCreateSeries}
        isExpanded={expandedPanel === 'series'}
        onToggle={() => onTogglePanel('series')}
      />

      {/* Characters Panel */}
      <CharactersNavigationPanel
        characters={characters}
        characterEntities={characterEntities}
        isLoading={isLoadingCharacters}
        selectedCharacterId={selectedCharacterId}
        onSelectCharacter={onSelectCharacter}
        onCreateCharacter={onCreateCharacter}
        isExpanded={expandedPanel === 'characters'}
        onToggle={() => onTogglePanel('characters')}
      />

      {/* World Lore Panel */}
      <WorldLoreNavigationPanel
        worldLore={worldLore}
        isLoading={isLoadingWorldLore}
        isExpanded={expandedPanel === 'worldLore'}
        onToggle={() => onTogglePanel('worldLore')}
      />
    </div>
  );
};

export default WorldEditorNavigationContent;
