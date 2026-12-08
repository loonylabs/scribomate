'use client';

/**
 * WorldOverviewSection - Combined view of World Details and WorldLore
 *
 * Shows in the left column when no character is selected (default view).
 * - World Details: Name, Description (editable)
 * - WorldLore: Premise, Rules, Places, etc. (read-only)
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { WorldDetailsSection } from '../WorldDetailsSection';
import { WorldLoreSection } from './WorldLoreSection';
import type { World } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';

interface WorldOverviewSectionProps {
  /** Current world data */
  world: World;
  /** Callback to update world data */
  onUpdateWorld: (worldId: string, updates: Partial<World>) => Promise<World>;
  /** WorldLore data (null if not yet created) */
  worldLore: WorldLore | null;
  /** Whether WorldLore is loading */
  isLoadingWorldLore?: boolean;
}

export const WorldOverviewSection: React.FC<WorldOverviewSectionProps> = ({
  world,
  onUpdateWorld,
  worldLore,
  isLoadingWorldLore,
}) => {
  return (
    <div className="p-6 space-y-8">
      {/* World Details (Editable) */}
      <WorldDetailsSection
        world={world}
        onUpdate={onUpdateWorld}
      />

      {/* Divider */}
      <div className="border-t border-border" />

      {/* World Lore (Read-only) */}
      <WorldLoreSection
        worldLore={worldLore}
        isLoading={isLoadingWorldLore}
      />
    </div>
  );
};

export default WorldOverviewSection;
