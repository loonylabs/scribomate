'use client';

/**
 * WorldEditorDetailView - Switch container for left column content
 *
 * Shows different content based on selection:
 * - default: WorldOverviewSection (World Details + WorldLore)
 * - character: CharacterDetailsView (Character editing)
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { WorldOverviewSection } from './WorldOverviewSection';
import { CharacterDetailsView } from './CharacterDetailsView';
import type { WorldEditorSelection } from '@/lib/hooks/worldEditor';
import type { World } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';

interface WorldEditorDetailViewProps {
  /** Current selection state */
  selection: WorldEditorSelection;
  /** Current world data */
  world: World;
  /** Callback to update world data */
  onUpdateWorld: (worldId: string, updates: Partial<World>) => Promise<World>;
  /** WorldLore data (null if not yet created) */
  worldLore: WorldLore | null;
  /** Whether WorldLore is loading */
  isLoadingWorldLore?: boolean;
  /** Callback to go back to overview (from character view) */
  onBackToOverview: () => void;
}

export const WorldEditorDetailView: React.FC<WorldEditorDetailViewProps> = ({
  selection,
  world,
  onUpdateWorld,
  worldLore,
  isLoadingWorldLore,
  onBackToOverview,
}) => {
  // Character Details View
  if (selection.type === 'character') {
    return (
      <CharacterDetailsView
        characterId={selection.characterId}
        onBack={onBackToOverview}
      />
    );
  }

  // Default: World Overview (World Details + WorldLore)
  return (
    <WorldOverviewSection
      world={world}
      onUpdateWorld={onUpdateWorld}
      worldLore={worldLore}
      isLoadingWorldLore={isLoadingWorldLore}
    />
  );
};

export default WorldEditorDetailView;
